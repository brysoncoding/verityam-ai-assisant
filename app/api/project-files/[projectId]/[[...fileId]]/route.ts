import { GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { accountRequest, noStore, privateJson as json, safeText } from "../../../../lib/account-request";
import { bucket, objectStorage } from "../../../../lib/project-storage";

export const runtime = "nodejs";

const maxBytes = 2 * 1024 * 1024;
const summary = `id, name, byte_length AS "byteLength", created_at AS "createdAt"`;
const notFound = () => json({ error: "Project or file not found." }, 404);
const unavailable = () => json({ error: "Project file storage is unavailable. Try again later." }, 503);

export async function GET(request: Request, context: RouteContext<"/api/project-files/[projectId]/[[...fileId]]">) {
  const account = await accountRequest(request);
  if (account instanceof Response) return account;
  const { owner, database, reading } = account;
  const { projectId, fileId } = await context.params;
  const id = fileId?.[0];
  if (!z.uuid().safeParse(projectId).success || (fileId && (fileId.length !== 1 || !z.uuid().safeParse(id).success))) return notFound();
  const scope = [owner, projectId];
  if (!(await database.query("SELECT 1 FROM echo_project WHERE owner_id = $1 AND id = $2", scope)).rowCount) return notFound();
  if (!objectStorage) return unavailable();

  if (reading && !id) {
    const q = new URL(request.url).searchParams.get("q")?.trim() ?? "";
    if (q.length > 160 || !safeText(q)) return json({ error: "Invalid file search." }, 400);
    const { rows } = await database.query(`SELECT ${summary}, indexed_at AS "indexedAt",
      CASE WHEN $3 = '' THEN NULL ELSE (
        SELECT chunk.content FROM echo_project_file_chunk AS chunk
        CROSS JOIN websearch_to_tsquery('english', $3) AS query
        WHERE chunk.owner_id = file.owner_id AND chunk.project_id = file.project_id AND chunk.file_id = file.id AND chunk.terms @@ query
        ORDER BY ts_rank_cd(chunk.terms, query) DESC, chunk.position LIMIT 1
      ) END AS excerpt
      FROM echo_project_file AS file WHERE owner_id = $1 AND project_id = $2 AND ready
      ORDER BY created_at DESC, id DESC`, [...scope, q]);
    return json({ files: q ? rows.filter((file) => file.excerpt !== null || file.name.toLowerCase().includes(q.toLowerCase())) : rows });
  }
  if (!id) return notFound();
  const key = [...scope, id];

  if (request.method === "DELETE") {
    await database.query("DELETE FROM echo_project_file WHERE owner_id = $1 AND project_id = $2 AND id = $3", key);
    return new Response(null, { status: 204, headers: noStore });
  }

  if (reading) {
    const { rows: [file] } = await database.query(`SELECT name, object_key FROM echo_project_file
      WHERE owner_id = $1 AND project_id = $2 AND id = $3 AND ready`, key);
    if (!file) return notFound();
    try {
      const object = await objectStorage.send(new GetObjectCommand({ Bucket: bucket, Key: file.object_key }),
        { abortSignal: AbortSignal.timeout(10_000) });
      if (!object.Body) return unavailable();
      const name = encodeURIComponent(file.name).replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16)}`);
      return new Response(object.Body.transformToWebStream(), { headers: { ...noStore,
        "Content-Type": "text/plain; charset=utf-8", "Content-Disposition": `attachment; filename*=UTF-8''${name}`,
        "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox", "Cross-Origin-Resource-Policy": "same-origin",
      } });
    } catch {
      return unavailable();
    }
  }

  const name = new URL(request.url).searchParams.get("name")?.trim() ?? "";
  if (name.length > 180 || !/[^.]+\.(txt|md|csv|json)$/i.test(name) || /[\x00-\x1f\x7f/\\]/.test(name) || !safeText(name)) {
    return json({ error: "Choose a .txt, .md, .csv or .json file with a valid name." }, 400);
  }
  if (request.headers.get("content-type") !== "application/octet-stream" || !request.body) {
    return json({ error: "Send file bytes as application/octet-stream." }, 415);
  }
  const reader = request.body.getReader();
  let bytes = 0;
  const chunks: Uint8Array[] = [];
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > maxBytes) {
        await reader.cancel();
        return json({ error: "Project files can be up to 2 MiB." }, 413);
      }
      chunks.push(chunk.value);
    }
  } catch {
    return json({ error: "Could not read the upload." }, 400);
  } finally {
    reader.releaseLock();
  }
  const body = Buffer.concat(chunks, bytes);
  try {
    if (!bytes || !safeText(new TextDecoder("utf-8", { fatal: true }).decode(body))) throw new Error();
  } catch {
    return json({ error: "Choose a nonempty UTF-8 text file." }, 400);
  }

  const digest = createHash("sha256").update(body).digest("hex");
  const connection = await database.connect();
  try {
    // Serialize reservations per project. Commit the key before writing to S3 so a failed upload can be cleaned up.
    await connection.query("BEGIN");
    if (!(await connection.query("SELECT 1 FROM echo_project WHERE owner_id = $1 AND id = $2 FOR UPDATE", scope)).rowCount) return notFound();
    const { rows: [capacity] } = await connection.query(`SELECT count(*)::int AS count, bool_or(id = $3) AS existing
      FROM echo_project_file WHERE owner_id = $1 AND project_id = $2`, key);
    if (!capacity.existing && capacity.count >= 50) return json({ error: "This project already has 50 files or pending uploads." }, 409);
    await connection.query(`INSERT INTO echo_project_file (owner_id, project_id, id, object_key, name, byte_length, content_digest)
      VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (owner_id, project_id, id) DO NOTHING`,
    [...key, `echo/project-files/${randomUUID()}`, name, bytes, digest]);
    await connection.query("COMMIT");

    // A deletion or competing retry cannot change this row during the PUT.
    await connection.query("BEGIN");
    const { rows: [file] } = await connection.query(`SELECT ${summary}, object_key, content_digest, ready FROM echo_project_file
      WHERE owner_id = $1 AND project_id = $2 AND id = $3 FOR UPDATE`, key);
    if (!file) return notFound();
    if (file.name !== name || file.content_digest !== digest) return json({ error: "This upload ID belongs to a different file." }, 409);
    if (file.ready) return json({ file: { id: file.id, name: file.name, byteLength: file.byteLength, createdAt: file.createdAt } });
    await objectStorage.send(new PutObjectCommand({ Bucket: bucket, Key: file.object_key, Body: body, ContentType: "text/plain; charset=utf-8" }),
      { abortSignal: AbortSignal.timeout(10_000) });
    const { rows: [ready] } = await connection.query(`UPDATE echo_project_file SET ready = true
      WHERE owner_id = $1 AND project_id = $2 AND id = $3 RETURNING ${summary}`, key);
    await connection.query("COMMIT");
    return json({ file: ready }, 201);
  } catch {
    return unavailable();
  } finally {
    try { await connection.query("ROLLBACK"); } finally { connection.release(); }
  }
}

export { GET as PUT, GET as DELETE };
