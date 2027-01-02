import type { QueryResult } from "pg";
import { accountRequest, noStore, privateJson } from "../../../lib/account-request";
import { defaultReplyStyle, replyStyle } from "../../../lib/reply-style";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(request: Request) {
  const account = await accountRequest(request);
  if (account instanceof Response) return account;
  const { database, user } = account;
  const { id, name, email, emailVerified, image, createdAt, updatedAt } = user;
  const profile = { id, name, email, emailVerified, image, createdAt, updatedAt };
  const include = new URL(request.url).searchParams.get("include");
  const headers = { ...noStore, "Content-Type": "application/json; charset=utf-8", "X-Content-Type-Options": "nosniff" };
  if (include === null) return Response.json({ profile }, {
    headers: { ...headers, "Content-Disposition": 'attachment; filename="echo-account.json"' },
  });
  if (include !== "library") return privateJson({ error: "Unknown export contents." }, 400);

  const sections = [
    ["conversations", `SELECT id, title, messages, state, pinned, saved, revision, root_id AS "rootId", source_id AS "sourceId",
      fork_after_id AS "forkAfterId", project_id AS "projectId", created_at AS "createdAt", updated_at AS "updatedAt", deleted_at AS "deletedAt"
      FROM echo_conversation WHERE owner_id = $1 AND ($2::uuid IS NULL OR id > $2) ORDER BY id LIMIT 1`],
    ["projects", `SELECT id, name, description, instructions, color, icon, revision, created_at AS "createdAt", updated_at AS "updatedAt"
      FROM echo_project WHERE owner_id = $1 AND ($2::uuid IS NULL OR id > $2) ORDER BY id LIMIT 25`],
    ["memories", `SELECT id, content, conversation_id AS "conversationId", project_id AS "projectId", revision,
      private_only AS "privateOnly", created_at AS "createdAt", updated_at AS "updatedAt" FROM echo_memory
      WHERE owner_id = $1 AND ($2::uuid IS NULL OR id > $2) ORDER BY id LIMIT 25`],
    ["projectLookups", `SELECT id, conversation_id AS "conversationId", project_id AS "projectId", reply_id AS "replyId",
      matches, created_at AS "createdAt" FROM echo_project_lookup
      WHERE owner_id = $1 AND ($2::uuid IS NULL OR id > $2) ORDER BY id LIMIT 50`],
    ["wikipediaLookups", `SELECT id, conversation_id AS "conversationId", outcome, matches, created_at AS "createdAt"
      FROM echo_wikipedia_lookup WHERE owner_id = $1 AND ($2::uuid IS NULL OR id > $2) ORDER BY id LIMIT 50`],
  ];
  const acquired = await database.connect().catch(() => null);
  if (!acquired) return privateJson({ error: "Echo couldn’t start the library export." }, 503);
  const connection = acquired;
  let broken = false;
  const onConnectionError = () => { broken = true; };
  connection.on("error", onConnectionError);
  try {
    await connection.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    await connection.query("SET LOCAL idle_in_transaction_session_timeout = '15s'");
    await connection.query("SET LOCAL statement_timeout = '10s'");
  } catch {
    connection.removeListener("error", onConnectionError);
    connection.release(true);
    return privateJson({ error: "Echo couldn’t start the library export." }, 503);
  }
  let released = false;
  async function close() {
    if (released) return;
    released = true;
    request.signal.removeEventListener("abort", onAbort);
    try { if (!broken) await connection.query("ROLLBACK"); }
    catch { broken = true; }
    connection.removeListener("error", onConnectionError);
    connection.release(broken);
  }
  const onAbort = () => { void close(); };
  request.signal.addEventListener("abort", onAbort, { once: true });
  const encode = new TextEncoder();
  async function* parts() {
    const { rows: [preferences] } = await connection.query(`SELECT
      (SELECT style FROM echo_reply_style WHERE owner_id = $1) AS style,
      (SELECT suggest FROM echo_memory_preferences WHERE owner_id = $1) AS suggest`, [id]);
    const style = replyStyle.safeParse(preferences?.style).data ?? defaultReplyStyle;
    yield `{"version":1,"profile":${JSON.stringify(profile)},"replyStyle":${JSON.stringify(style)},"memoryPreferences":{"suggest":${preferences?.suggest ?? false}}`;
    for (const [label, query] of sections) {
      yield `,"${label}":[`;
      let cursor: string | null = null;
      while (!released && !request.signal.aborted) {
        const result: QueryResult<{ id: string }> = await connection.query(query, [id, cursor]);
        if (!result.rows.length) break;
        yield `${cursor ? "," : ""}${result.rows.map((row) => JSON.stringify(row)).join(",")}`;
        cursor = result.rows.at(-1)!.id;
      }
      yield "]";
    }
    yield "}";
  }
  const iterator = parts();
  return new Response(new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        if (request.signal.aborted) throw new Error("Canceled export");
        const { done, value } = await iterator.next();
        if (done) { await close(); controller.close(); }
        else controller.enqueue(encode.encode(value));
      } catch (failure) { await close(); controller.error(failure); }
    },
    cancel: close,
  }), { headers: { ...headers, "Content-Disposition": 'attachment; filename="echo-library.json"' } });
}
