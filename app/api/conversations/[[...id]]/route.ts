import { z } from "zod";
import { auth, database } from "../../../lib/auth";

export const runtime = "nodejs";

const noStore = { "Cache-Control": "no-store" };
const maxBodyBytes = 1024 * 1024;
const safeText = (value: string) => !value.includes("\0") && value.isWellFormed();
const title = z.string().trim().min(1).max(160).refine(safeText);
const state = z.enum(["active", "archived", "deleted"]);
const message = z.strictObject({
  id: z.uuid(),
  role: z.enum(["user", "assistant"]),
  content: z.string().min(1).max(64000).refine(safeText),
});
const transcript = z.array(message).max(500).refine((messages) =>
  new Set(messages.map(({ id }) => id.toLowerCase())).size === messages.length);
const createBody = z.strictObject({ id: z.uuid(), title: title.optional(), messages: transcript });
const forkBody = z.strictObject({ id: z.uuid(), title: title.optional(), revision: z.number().int().positive(),
  through: z.uuid().nullable(), append: transcript.optional() });
const promoteBody = forkBody.omit({ through: true, append: true })
  .transform((data) => ({ ...data, through: null, append: [] }));
const patchBody = z.strictObject({
  revision: z.number().int().min(1).max(2147483646),
  writeId: z.uuid(),
  title: title.optional(),
  state: state.optional(),
  pinned: z.boolean().optional(),
  saved: z.boolean().optional(),
  append: transcript.optional(),
}).refine(({ title, state, pinned, saved, append }) =>
  title !== undefined || state !== undefined || pinned !== undefined || saved !== undefined || !!append?.length);
const listQuery = z.object({
  state: state.default("active"),
  q: z.string().trim().max(160).refine(safeText).default(""),
  saved: z.enum(["true", "false"]).optional(),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
});
const summary = `id, title, state, pinned, saved, revision, created_at AS "createdAt",
  updated_at AS "updatedAt", deleted_at AS "deletedAt", root_id AS "rootId",
  source_id AS "sourceId", fork_after_id AS "forkAfterId"`;

function json(value: unknown, status = 200) {
  return Response.json(value, { status, headers: noStore });
}

export async function GET(request: Request, context: RouteContext<"/api/conversations/[[...id]]">) {
  return handle(request, (await context.params).id);
}

export { GET as POST, GET as PATCH };

async function handle(request: Request, segments: string[] | undefined) {
  if (!auth || !database) return json({ error: "Echo accounts are not configured." }, 503);
  const { method } = request;
  if (method !== "GET" && method !== "HEAD" && request.headers.get("origin") !== new URL(auth.options.baseURL as string).origin) {
    return json({ error: "Use the Echo app to change a conversation." }, 403);
  }
  const session = await auth.api.getSession({ headers: request.headers, query: { disableRefresh: true } });
  if (!session) return json({ error: "Sign in to use conversations." }, 401);
  const owner = session.user.id;
  const expectedAccount = request.headers.get("x-echo-account");
  if (expectedAccount !== null && expectedAccount !== owner) {
    return json({ error: "Your Echo account changed. Reopen conversations before continuing." }, 401);
  }
  const id = segments?.[0];
  const operation = segments?.[1];
  const reading = method === "GET" || method === "HEAD";
  if (segments && (!z.uuid().safeParse(id).success || segments.length > 2 || (operation &&
    !(reading && operation === "branches") && !(method === "POST" && (operation === "fork" || operation === "promote"))))) {
    return json({ error: "Conversation not found." }, 404);
  }

  const url = new URL(request.url);
  if (reading) {
    if (!id) {
      const filters = listQuery.safeParse(Object.fromEntries(url.searchParams));
      if (!filters.success) return json({ error: "Invalid search filters." }, 400);
      const { state, q, saved, offset } = filters.data;
      const { rows } = await database.query(`SELECT ${summary} FROM echo_conversation
        WHERE owner_id = $1 AND root_id IS NULL AND state = $2 AND ($3::boolean IS NULL OR saved = $3)
          AND ($4::text = '' OR strpos(lower(title), lower($4)) > 0 OR EXISTS (
            SELECT 1 FROM jsonb_array_elements(messages) AS entry
            WHERE strpos(lower(entry->>'content'), lower($4)) > 0))
        ORDER BY pinned DESC, updated_at DESC, id DESC LIMIT 51 OFFSET $5`,
      [owner, state, saved ?? null, q, offset]);
      return json({ conversations: rows.slice(0, 50), nextOffset: rows.length > 50 ? offset + 50 : null });
    }

    const { rows: [conversation] } = await database.query(`SELECT ${summary}${operation ? "" : ", messages"}
      FROM echo_conversation WHERE owner_id = $1 AND id = $2`, [owner, id]);
    if (!conversation) return json({ error: "Conversation not found." }, 404);
    if (operation === "branches") {
      const page = listQuery.shape.offset.safeParse(url.searchParams.get("offset") ?? 0);
      if (!page.success) return json({ error: "Invalid branch page." }, 400);
      const { rows } = await database.query(`SELECT ${summary} FROM echo_conversation
        WHERE owner_id = $1 AND root_id = $2 AND state <> 'deleted'
        ORDER BY created_at, id LIMIT 51 OFFSET $3`, [owner, conversation.rootId ?? id, page.data]);
      return json({ branches: rows.slice(0, 50), nextOffset: rows.length > 50 ? page.data + 50 : null });
    }
    const format = url.searchParams.get("export");
    if (format === null) return json({ conversation });
    if (format === "json") return Response.json({ conversation }, {
      headers: { ...noStore, "Content-Disposition": `attachment; filename="echo-${id}.json"` },
    });
    if (format === "markdown") return new Response(`# ${conversation.title}\n${conversation.messages.map(
      ({ role, content }: z.infer<typeof message>) => `\n## ${role === "user" ? "You" : "Echo"}\n\n${content}\n`,
    ).join("")}`, {
      headers: { ...noStore, "Content-Type": "text/markdown; charset=utf-8", "X-Content-Type-Options": "nosniff",
        "Content-Disposition": `attachment; filename="echo-${id}.md"` },
    });
    return json({ error: "Use JSON or Markdown export." }, 400);
  }

  if (!operation && (method === "POST") === Boolean(id)) return json({ error: "Conversation route not found." }, 404);
  if (request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() !== "application/json" || !request.body) {
    return json({ error: "Send a JSON request body." }, 415);
  }
  let input: unknown;
  const reader = request.body.getReader();
  try {
    const decoder = new TextDecoder("utf-8", { fatal: true });
    let bytes = 0;
    let value = "";
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > maxBodyBytes) {
        await reader.cancel();
        return json({ error: "This conversation write is too large." }, 413);
      }
      value += decoder.decode(chunk.value, { stream: true });
    }
    input = JSON.parse(value + decoder.decode());
  } catch {
    return json({ error: "Invalid JSON request." }, 400);
  } finally {
    reader.releaseLock();
  }

  if (operation) {
    const fork = operation === "fork";
    const parsed = (fork ? forkBody : promoteBody).safeParse(input);
    if (!parsed.success || parsed.data.id.toLowerCase() === id?.toLowerCase()) {
      return json({ error: "Invalid conversation copy." }, 400);
    }
    const { id: newId, revision, title, append } = parsed.data;
    const through = parsed.data.through?.toLowerCase() ?? null;
    const { rows: [existing] } = await database.query(`SELECT ${summary} FROM echo_conversation
      WHERE owner_id = $1 AND id = $2`, [owner, newId]);
    if (existing) {
      if (existing.sourceId === id?.toLowerCase() && Boolean(existing.rootId) === fork && existing.forkAfterId === through) {
        return json({ conversation: existing });
      }
      return json({ error: "This conversation ID is already in use." }, 409);
    }
    const { rows: [source] } = await database.query(`SELECT ${summary}, messages FROM echo_conversation
      WHERE owner_id = $1 AND id = $2`, [owner, id]);
    if (!source) return json({ error: "Conversation not found." }, 404);
    if (source.state !== "active" || source.revision !== revision || (!fork && !source.rootId)) {
      return json({ error: "Open the current conversation before copying it." }, 409);
    }
    const original = source.messages as z.infer<typeof transcript>;
    const end = through ? original.findIndex(({ id }) => id.toLowerCase() === through) : -1;
    if (through && end < 0) return json({ error: "The fork point isn’t in this conversation." }, 400);
    const messages = fork ? [...original.slice(0, end + 1), ...(append ?? [])] : original;
    const serialized = JSON.stringify(messages);
    if (!transcript.safeParse(messages).success || new TextEncoder().encode(serialized).byteLength > 2 * maxBodyBytes) {
      return json({ error: "This conversation copy is too large or contains duplicate messages." }, 400);
    }
    const { rows: [created] } = await database.query(`INSERT INTO echo_conversation
      (owner_id, id, title, messages, root_id, source_id, fork_after_id)
      SELECT owner_id, $3, $5, $6, $7, id, $8 FROM echo_conversation AS source
      WHERE owner_id = $1 AND id = $2 AND revision = $4 AND state = 'active'
        AND (root_id IS NULL OR EXISTS (SELECT 1 FROM echo_conversation AS root
          WHERE root.owner_id = source.owner_id AND root.id = source.root_id AND root.state = 'active'))
      ON CONFLICT (owner_id, id) DO NOTHING RETURNING ${summary}`,
    [owner, id, newId, revision, title ?? source.title, serialized, fork ? source.rootId ?? source.id : null, through]);
    if (!created) return json({ error: "Conversation changed. Reload before retrying." }, 409);
    return json({ conversation: created }, 201);
  }

  if (method === "POST") {
    const parsed = createBody.safeParse(input);
    if (!parsed.success) return json({ error: "Invalid conversation." }, 400);
    const { id, messages } = parsed.data;
    const firstLine = messages.find(({ role }) => role === "user")?.content.replace(/\s+/g, " ").trim();
    const chars = Array.from(firstLine ?? "");
    const automatic = chars.length > 42 ? `${chars.slice(0, 42).join("")}…` : firstLine;
    const { rows: [created] } = await database.query(`INSERT INTO echo_conversation (owner_id, id, title, messages)
      VALUES ($1, $2, $3, $4) ON CONFLICT (owner_id, id) DO NOTHING RETURNING ${summary}`,
    [owner, id, parsed.data.title ?? (automatic || "New Echo Chat"), JSON.stringify(messages)]);
    if (created) return json({ conversation: created }, 201);
    const { rows: [existing] } = await database.query(`SELECT ${summary} FROM echo_conversation
      WHERE owner_id = $1 AND id = $2`, [owner, id]);
    return json({ conversation: existing });
  }

  const parsed = patchBody.safeParse(input);
  if (!parsed.success) return json({ error: "Invalid conversation change." }, 400);
  const { revision, writeId, title: newTitle, state: newState, pinned, saved, append } = parsed.data;
  const { rows: [changed] } = await database.query(`UPDATE echo_conversation AS c SET
    title = COALESCE($5, title), state = COALESCE($6, state),
    pinned = COALESCE($7, pinned), saved = COALESCE($8, saved),
    messages = messages || COALESCE($9::jsonb, '[]'::jsonb),
    deleted_at = CASE WHEN $6 = 'deleted' THEN COALESCE(deleted_at, CURRENT_TIMESTAMP)
      WHEN $6 IS NOT NULL THEN NULL ELSE deleted_at END,
    revision = revision + 1, last_write_id = $4, updated_at = CURRENT_TIMESTAMP
    WHERE owner_id = $1 AND id = $2 AND revision = $3 AND last_write_id IS DISTINCT FROM $4
      AND (state <> 'deleted' OR $6 = 'active')
      AND ($9::jsonb IS NULL OR (state = 'active' AND COALESCE($6, state) = 'active'
        AND jsonb_array_length(messages || $9) <= 500
        AND octet_length((messages || $9)::text) <= 2 * 1024 * 1024
        AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(c.messages) AS old
          JOIN jsonb_array_elements($9) AS incoming ON lower(old->>'id') = lower(incoming->>'id'))))
    RETURNING ${summary}`,
  [owner, id, revision, writeId, newTitle ?? null, newState ?? null, pinned ?? null, saved ?? null,
    append?.length ? JSON.stringify(append) : null]);
  if (changed) return json({ conversation: changed });

  const { rows: [current] } = await database.query(`SELECT ${summary},
    COALESCE(last_write_id = $3, false) AS replay FROM echo_conversation WHERE owner_id = $1 AND id = $2`,
  [owner, id, writeId]);
  if (!current) return json({ error: "Conversation not found." }, 404);
  const { replay, ...conversation } = current;
  if (replay && conversation.revision === revision + 1) return json({ conversation });
  return json({ error: conversation.revision === revision ? "This change cannot be applied." : "Conversation changed. Reload before retrying.",
    revision: conversation.revision }, 409);
}
