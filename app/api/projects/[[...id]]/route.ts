import { z } from "zod";
import { accountRequest, privateJson as json, readJson, safeText } from "../../../lib/account-request";

export const runtime = "nodejs";

const details = z.strictObject({
  name: z.string().trim().min(1).max(100).refine(safeText),
  description: z.string().trim().max(2000).refine(safeText).optional(),
  instructions: z.string().max(12000).refine(safeText).optional(),
  color: z.string().regex(/^#[\da-f]{6}$/i).optional(),
  icon: z.enum(["folder", "book", "code", "star", "compass"]).optional(),
});
const create = details.extend({ id: z.uuid() });
const update = details.partial().extend({ revision: z.number().int().min(1).max(2147483646) })
  .refine(({ revision: _revision, ...changes }) => Object.keys(changes).length > 0);
const search = z.object({ q: z.string().trim().max(100).refine(safeText).default(""),
  offset: z.coerce.number().int().min(0).max(100_000).default(0) });
const summary = `id, name, description, color, icon, revision, created_at AS "createdAt", updated_at AS "updatedAt"`;

export async function GET(request: Request, context: RouteContext<"/api/projects/[[...id]]">) {
  const account = await accountRequest(request);
  if (account instanceof Response) return account;
  const { owner, database, reading } = account;
  const segments = (await context.params).id;
  const id = segments?.[0];
  if (segments && (segments.length !== 1 || !z.uuid().safeParse(id).success)) return json({ error: "Project not found." }, 404);

  if (reading) {
    if (id) {
      const { rows: [project] } = await database.query(`SELECT ${summary}, instructions FROM echo_project
        WHERE owner_id = $1 AND id = $2`, [owner, id]);
      return project ? json({ project }) : json({ error: "Project not found." }, 404);
    }
    const parsed = search.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!parsed.success) return json({ error: "Invalid project search." }, 400);
    const { q, offset } = parsed.data;
    const { rows } = await database.query(`SELECT ${summary} FROM echo_project WHERE owner_id = $1
      AND ($2 = '' OR strpos(lower(name), lower($2)) > 0 OR strpos(lower(description), lower($2)) > 0)
      ORDER BY updated_at DESC, id DESC LIMIT 51 OFFSET $3`, [owner, q, offset]);
    return json({ projects: rows.slice(0, 50), nextOffset: rows.length > 50 ? offset + 50 : null });
  }

  const adding = request.method === "POST";
  if (adding === Boolean(id)) return json({ error: "Project route not found." }, 404);
  const parsed = await readJson(request);
  if (parsed instanceof Response) return parsed;

  if (adding) {
    const result = create.safeParse(parsed.input);
    if (!result.success) return json({ error: "Invalid project." }, 400);
    const { id, name, description = "", instructions = "", color = "#3B82F6", icon = "folder" } = result.data;
    const { rows: [project] } = await database.query(`INSERT INTO echo_project (owner_id, id, name, description, instructions, color, icon)
      VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (owner_id, id) DO NOTHING RETURNING ${summary}, instructions`,
    [owner, id, name, description, instructions, color, icon]);
    if (project) return json({ project }, 201);
    const { rows: [existing] } = await database.query(`SELECT ${summary}, instructions FROM echo_project
      WHERE owner_id = $1 AND id = $2`, [owner, id]);
    return json({ project: existing });
  }

  const result = update.safeParse(parsed.input);
  if (!result.success) return json({ error: "Invalid project change." }, 400);
  const { revision, name, description, instructions, color, icon } = result.data;
  const { rows: [project] } = await database.query(`UPDATE echo_project SET name = COALESCE($4, name),
    description = COALESCE($5, description), instructions = COALESCE($6, instructions),
    color = COALESCE($7, color), icon = COALESCE($8, icon), revision = revision + 1, updated_at = CURRENT_TIMESTAMP
    WHERE owner_id = $1 AND id = $2 AND revision = $3 RETURNING ${summary}, instructions`,
  [owner, id, revision, name ?? null, description ?? null, instructions ?? null, color ?? null, icon ?? null]);
  if (project) return json({ project });
  const { rows: [current] } = await database.query(`SELECT revision FROM echo_project WHERE owner_id = $1 AND id = $2`, [owner, id]);
  return current ? json({ error: "Project changed. Reload before retrying.", revision: current.revision }, 409)
    : json({ error: "Project not found." }, 404);
}

export { GET as POST, GET as PATCH };
