import { z } from "zod";
import { accountRequest, privateJson as json, readJson, safeText } from "../../../lib/account-request";

export const runtime = "nodejs";

const text = z.string().trim().min(1).max(1200).refine(safeText);
const scope = z.discriminatedUnion("kind", [z.strictObject({ kind: z.literal("personal") }),
  z.strictObject({ kind: z.literal("conversation"), id: z.uuid() }), z.strictObject({ kind: z.literal("project"), id: z.uuid() })]);
const create = z.strictObject({ id: z.uuid(), content: text, scope, privateOnly: z.boolean().default(false) });
const revise = z.strictObject({ content: text, revision: z.number().int().min(1).max(2147483646), privateOnly: z.boolean().optional() });
const remove = revise.pick({ revision: true });
const listing = z.object({ conversationId: z.uuid().optional(), offset: z.coerce.number().int().min(0).max(100000).default(0) });
const columns = `id, content, conversation_id AS "conversationId", project_id AS "projectId", revision,
  private_only AS "privateOnly", created_at AS "createdAt", updated_at AS "updatedAt"`;

export async function GET(request: Request, context: RouteContext<"/api/memories/[[...id]]">) {
  const account = await accountRequest(request);
  if (account instanceof Response) return account;
  const { database, owner } = account;
  const segments = (await context.params).id;
  const id = segments?.[0];
  if (segments && (segments.length !== 1 || !z.uuid().safeParse(id).success)) return json({ error: "Memory not found." }, 404);

  if (request.method === "GET" || request.method === "HEAD") {
    if (id) {
      const { rows: [memory] } = await database.query(`SELECT ${columns} FROM echo_memory WHERE owner_id = $1 AND id = $2`, [owner, id]);
      return memory ? json({ memory }) : json({ error: "Memory not found." }, 404);
    }
    const query = listing.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!query.success) return json({ error: "Invalid memory view." }, 400);
    const { conversationId, offset } = query.data;
    const chat = conversationId ? (await database.query<{ projectId: string | null }>(`SELECT root.project_id AS "projectId"
      FROM echo_conversation AS chat JOIN echo_conversation AS root ON root.owner_id = chat.owner_id AND root.id = COALESCE(chat.root_id, chat.id)
      WHERE chat.owner_id = $1 AND chat.id = $2 AND chat.state = 'active' AND root.state = 'active'`, [owner, conversationId])).rows[0] : null;
    if (conversationId && !chat) return json({ error: "Conversation not found." }, 404);
    const projectId = chat?.projectId ?? null;
    const [{ rows }, { rows: [preferences] }] = await Promise.all([
      database.query(`SELECT ${columns} FROM echo_memory WHERE owner_id = $1
        AND ((conversation_id IS NULL AND project_id IS NULL) OR conversation_id = $2 OR project_id = $3)
        ORDER BY updated_at DESC, id DESC LIMIT 31 OFFSET $4`, [owner, conversationId ?? null, projectId, offset]),
      database.query<{ suggest: boolean }>("SELECT suggest FROM echo_memory_preferences WHERE owner_id = $1", [owner]),
    ]);
    return json({ memories: rows.slice(0, 30), nextOffset: rows.length > 30 ? offset + 30 : null, projectId,
      suggest: preferences?.suggest ?? false });
  }

  if ((request.method === "POST") === Boolean(id)) return json({ error: "Memory not found." }, 404);
  const body = await readJson(request);
  if (body instanceof Response) return body;
  if (request.method === "POST") {
    const parsed = create.safeParse(body.input);
    if (!parsed.success) return json({ error: "Invalid memory." }, 400);
    const { id, content, scope, privateOnly } = parsed.data;
    const conversationId = scope.kind === "conversation" ? scope.id : null;
    const projectId = scope.kind === "project" ? scope.id : null;
    const { rows: [memory] } = await database.query(`INSERT INTO echo_memory (owner_id, id, content, conversation_id, project_id, private_only)
      SELECT $1, $2, $3, $4::uuid, $5::uuid, $6
      WHERE ($4::uuid IS NULL OR EXISTS (SELECT 1 FROM echo_conversation AS chat JOIN echo_conversation AS root
        ON root.owner_id = chat.owner_id AND root.id = COALESCE(chat.root_id, chat.id)
        WHERE chat.owner_id = $1 AND chat.id = $4 AND chat.state = 'active' AND root.state = 'active'))
      AND ($5::uuid IS NULL OR EXISTS (SELECT 1 FROM echo_project WHERE owner_id = $1 AND id = $5))
      ON CONFLICT (owner_id, id) DO NOTHING RETURNING ${columns}`, [owner, id, content, conversationId, projectId, privateOnly]);
    if (memory) return json({ memory }, 201);
    const { rows: [existing] } = await database.query(`SELECT ${columns} FROM echo_memory WHERE owner_id = $1 AND id = $2`, [owner, id]);
    if (!existing) return json({ error: "Memory scope not found." }, 404);
    return existing.content === content && existing.conversationId === (conversationId?.toLowerCase() ?? null)
      && existing.projectId === (projectId?.toLowerCase() ?? null) && existing.privateOnly === privateOnly
      ? json({ memory: existing }) : json({ error: "That memory ID is already in use." }, 409);
  }

  const deleting = request.method === "DELETE";
  const parsed = (deleting ? remove : revise).safeParse(body.input);
  if (!parsed.success) return json({ error: "Invalid memory change." }, 400);
  const { revision } = parsed.data;
  const content = "content" in parsed.data ? parsed.data.content : undefined;
  const privateOnly = "privateOnly" in parsed.data ? parsed.data.privateOnly : undefined;
  const { rows: [memory] } = await database.query(deleting
    ? `DELETE FROM echo_memory WHERE owner_id = $1 AND id = $2 AND revision = $3 RETURNING id`
    : `UPDATE echo_memory SET content = $4, private_only = COALESCE($5, private_only), revision = revision + 1, updated_at = CURRENT_TIMESTAMP
       WHERE owner_id = $1 AND id = $2 AND revision = $3 RETURNING ${columns}`,
  deleting ? [owner, id, revision] : [owner, id, revision, content, privateOnly ?? null]);
  if (memory) return deleting ? json({ deleted: true }) : json({ memory });
  const { rowCount } = await database.query(`SELECT id FROM echo_memory WHERE owner_id = $1 AND id = $2`, [owner, id]);
  return rowCount ? json({ error: "Memory changed. Reload before retrying." }, 409) : json({ error: "Memory not found." }, 404);
}

export { GET as POST, GET as PATCH, GET as DELETE };
