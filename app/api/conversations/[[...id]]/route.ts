import { createHash } from "node:crypto";
import { z } from "zod";
import { accountRequest, maxBodyBytes, noStore, privateJson as json, readJson, safeText } from "../../../lib/account-request";

export const runtime = "nodejs";

const title = z.string().trim().min(1).max(160).refine(safeText);
const state = z.enum(["active", "archived", "deleted"]);
const replyRating = z.enum(["helpful", "not-helpful"]);
const message = z.strictObject({
  id: z.uuid(),
  role: z.enum(["user", "assistant"]),
  content: z.string().min(1).max(64000).refine(safeText),
});
const transcript = z.array(message).max(500).refine((messages) =>
  new Set(messages.map(({ id }) => id.toLowerCase())).size === messages.length);
const storedTranscript = z.array(message.extend({
  sources: z.array(z.strictObject({ projectId: z.uuid(), fileId: z.uuid(), name: z.string().max(180) })).max(3).optional(),
  generatedBy: z.strictObject({ provider: z.string().max(32), model: z.string().max(120) }).optional(),
  feedback: replyRating.optional(),
})).max(500).refine((messages) => new Set(messages.map(({ id }) => id.toLowerCase())).size === messages.length);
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
  projectId: z.uuid().nullable().optional(),
  removeMessageId: z.uuid().optional(),
  replyFeedback: z.strictObject({ messageId: z.uuid(), rating: replyRating.nullable() }).optional(),
}).refine(({ title, state, pinned, saved, append, projectId, removeMessageId, replyFeedback }) => removeMessageId || replyFeedback
  ? !(removeMessageId && replyFeedback) && [title, state, pinned, saved, append, projectId].every((value) => value === undefined)
  : title !== undefined || state !== undefined || pinned !== undefined || saved !== undefined || !!append?.length || projectId !== undefined);
const listQuery = z.object({
  state: state.default("active"),
  q: z.string().trim().max(160).refine(safeText).default(""),
  saved: z.enum(["true", "false"]).optional(),
  project: z.union([z.uuid(), z.literal("none")]).optional(),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
});
const summary = `id, title, state, pinned, saved, revision, created_at AS "createdAt",
  updated_at AS "updatedAt", deleted_at AS "deletedAt", root_id AS "rootId",
  source_id AS "sourceId", fork_after_id AS "forkAfterId", project_id AS "projectId"`;

export async function GET(request: Request, context: RouteContext<"/api/conversations/[[...id]]">) {
  return handle(request, (await context.params).id);
}

export { GET as POST, GET as PATCH };

async function handle(request: Request, segments: string[] | undefined) {
  const account = await accountRequest(request);
  if (account instanceof Response) return account;
  const { owner, database, reading } = account;
  const { method } = request;
  const id = segments?.[0];
  const operation = segments?.[1];
  if (segments && (!z.uuid().safeParse(id).success || segments.length > 2 || (operation &&
    !(reading && (operation === "branches" || operation === "activity")) && !(method === "POST" && (operation === "fork" || operation === "promote"))))) {
    return json({ error: "Conversation not found." }, 404);
  }

  const url = new URL(request.url);
  if (reading) {
    if (!id) {
      const filters = listQuery.safeParse(Object.fromEntries(url.searchParams));
      if (!filters.success) return json({ error: "Invalid search filters." }, 400);
      const { state, q, saved, offset, project } = filters.data;
      const { rows } = await database.query(`SELECT ${summary} FROM echo_conversation
        WHERE owner_id = $1 AND root_id IS NULL AND state = $2 AND ($3::boolean IS NULL OR saved = $3)
          AND (NOT $6::boolean OR project_id IS NOT DISTINCT FROM $7::uuid)
          AND ($4::text = '' OR strpos(lower(title), lower($4)) > 0 OR EXISTS (
            SELECT 1 FROM jsonb_array_elements(messages) AS entry
            WHERE strpos(lower(entry->>'content'), lower($4)) > 0))
        ORDER BY pinned DESC, updated_at DESC, id DESC LIMIT 51 OFFSET $5`,
      [owner, state, saved ?? null, q, offset, project !== undefined, project === "none" ? null : project ?? null]);
      return json({ conversations: rows.slice(0, 50), nextOffset: rows.length > 50 ? offset + 50 : null });
    }

    const { rows: [conversation] } = await database.query(`SELECT ${summary}${operation ? "" : ", messages"}
      FROM echo_conversation WHERE owner_id = $1 AND id = $2`, [owner, id]);
    if (!conversation) return json({ error: "Conversation not found." }, 404);
    if (operation === "activity") {
      const [{ rows: lookups }, { rows: searches }] = await Promise.all([
        database.query(`SELECT lookup.id, lookup.matches, lookup.created_at AS "createdAt", project.name AS "projectName"
          FROM echo_project_lookup AS lookup JOIN echo_project AS project ON project.owner_id = lookup.owner_id AND project.id = lookup.project_id
          WHERE lookup.owner_id = $1 AND lookup.conversation_id = $2 ORDER BY lookup.created_at DESC, lookup.id DESC LIMIT 20`, [owner, id]),
        database.query(`SELECT id, outcome, matches, created_at AS "createdAt" FROM echo_wikipedia_lookup
          WHERE owner_id = $1 AND conversation_id = $2 ORDER BY created_at DESC, id DESC LIMIT 20`, [owner, id]),
      ]);
      return json({ lookups, searches });
    }
    if (operation === "branches") {
      const page = listQuery.shape.offset.safeParse(url.searchParams.get("offset") ?? 0);
      if (!page.success) return json({ error: "Invalid branch page." }, 400);
      const { rows } = await database.query(`SELECT ${summary} FROM echo_conversation
        WHERE owner_id = $1 AND root_id = $2
        ORDER BY created_at, id LIMIT 51 OFFSET $3`, [owner, conversation.rootId ?? id, page.data]);
      return json({ branches: rows.slice(0, 50), nextOffset: rows.length > 50 ? page.data + 50 : null });
    }
    const format = url.searchParams.get("export");
    if (format === null) {
      const { rows: [rootChat] } = conversation.rootId ? await database.query(`SELECT project_id AS "projectId"
        FROM echo_conversation WHERE owner_id = $1 AND id = $2`, [owner, conversation.rootId]) : { rows: [conversation] };
      return json({ conversation: { ...conversation, replyProjectId: rootChat?.projectId ?? null } });
    }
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
  const body = await readJson(request);
  if (body instanceof Response) return body;
  const { input } = body;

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
    const original = source.messages as z.infer<typeof storedTranscript>;
    const end = through ? original.findIndex(({ id }) => id.toLowerCase() === through) : -1;
    if (through && end < 0) return json({ error: "The fork point isn’t in this conversation." }, 400);
    const copies = (fork ? original.slice(0, end + 1) : original).map(({ feedback: _feedback, ...entry }) => entry);
    const messages = [...copies, ...(append ?? [])];
    const serialized = JSON.stringify(messages);
    if (!storedTranscript.safeParse(messages).success || new TextEncoder().encode(serialized).byteLength > 2 * maxBodyBytes) {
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
  const { revision, writeId, title: newTitle, state: newState, pinned, saved, append, projectId, removeMessageId, replyFeedback } = parsed.data;
  const targetMessage = removeMessageId ?? replyFeedback?.messageId;
  const digest = createHash("sha256").update(JSON.stringify(parsed.data)).digest("hex");
  const { rows: [changed] } = await database.query(`WITH changed AS (UPDATE echo_conversation AS c SET
    title = COALESCE($5, title), state = COALESCE($6, state),
    pinned = COALESCE($7, pinned), saved = COALESCE($8, saved),
    project_id = CASE WHEN $10 THEN $11::uuid ELSE project_id END,
    messages = CASE WHEN $13::text IS NULL THEN messages || COALESCE($9::jsonb, '[]'::jsonb)
      ELSE (SELECT COALESCE(jsonb_agg(CASE WHEN lower(entry->>'id') <> $13 THEN entry
        WHEN $15::text IS NULL THEN entry - 'feedback' ELSE entry || jsonb_build_object('feedback', $15) END ORDER BY position), '[]'::jsonb)
        FROM jsonb_array_elements(c.messages) WITH ORDINALITY AS transcript(entry, position)
        WHERE NOT $14::boolean OR lower(entry->>'id') <> $13) END,
    deleted_at = CASE WHEN $6 = 'deleted' THEN COALESCE(deleted_at, CURRENT_TIMESTAMP)
      WHEN $6 IS NOT NULL THEN NULL ELSE deleted_at END,
    revision = revision + 1, updated_at = CURRENT_TIMESTAMP
    WHERE owner_id = $1 AND id = $2 AND revision = $3 AND NOT EXISTS (
      SELECT 1 FROM echo_conversation_write AS receipt WHERE receipt.owner_id = $1 AND receipt.conversation_id = $2 AND receipt.write_id = $4)
      AND (state <> 'deleted' OR $6 = 'active')
      AND (NOT $10 OR (root_id IS NULL AND ($11::uuid IS NULL OR EXISTS (
        SELECT 1 FROM echo_project AS project WHERE project.owner_id = c.owner_id AND project.id = $11))))
      AND ($13::text IS NULL OR (state = 'active' AND EXISTS (
        SELECT 1 FROM jsonb_array_elements(c.messages) AS entry
        WHERE lower(entry->>'id') = $13 AND ($14::boolean OR entry->>'role' = 'assistant'))))
      AND ($9::jsonb IS NULL OR (state = 'active' AND COALESCE($6, state) = 'active'
        AND jsonb_array_length(messages || $9) <= 500
        AND octet_length((messages || $9)::text) <= 2 * 1024 * 1024
        AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(c.messages) AS old
          JOIN jsonb_array_elements($9) AS incoming ON lower(old->>'id') = lower(incoming->>'id'))))
    RETURNING ${summary}
  ), recorded AS (
    INSERT INTO echo_conversation_write (owner_id, conversation_id, write_id, base_revision, payload_digest)
    SELECT $1, $2, $4, $3, $12 FROM changed RETURNING write_id
  ) SELECT changed.* FROM changed CROSS JOIN recorded`,
  [owner, id, revision, writeId, newTitle ?? null, newState ?? null, pinned ?? null, saved ?? null,
    append?.length ? JSON.stringify(append) : null, projectId !== undefined, projectId ?? null, digest,
    targetMessage?.toLowerCase() ?? null, Boolean(removeMessageId), replyFeedback?.rating ?? null]).catch((error: unknown) => {
    // A concurrent reuse can claim the receipt while this statement waits on the conversation row.
    // PostgreSQL rolls back both changes on a duplicate receipt; resolve against the committed receipt below.
    if (error instanceof Error && "constraint" in error && error.constraint === "echo_conversation_write_pkey") return { rows: [] };
    throw error;
  });
  if (changed) return json({ conversation: changed });

  const { rows: [current] } = await database.query(`SELECT ${summary},
    (SELECT payload_digest = $4 AND base_revision = $5 FROM echo_conversation_write
      WHERE owner_id = $1 AND conversation_id = $2 AND write_id = $3) AS replay
    FROM echo_conversation WHERE owner_id = $1 AND id = $2`,
  [owner, id, writeId, digest, revision]);
  if (!current) return json({ error: "Conversation not found." }, 404);
  const { replay, ...conversation } = current;
  if (replay) return json({ conversation });
  if (replay === false) return json({ error: "This write ID belongs to a different change.", revision: conversation.revision }, 409);
  return json({ error: conversation.revision === revision ? "This change cannot be applied." : "Conversation changed. Reload before retrying.",
    revision: conversation.revision }, 409);
}
