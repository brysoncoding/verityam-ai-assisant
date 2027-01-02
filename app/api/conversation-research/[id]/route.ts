import { z } from "zod";
import { accountRequest, privateJson as json, readJson, safeText } from "../../../lib/account-request";

export const runtime = "nodejs";

const requestSchema = z.strictObject({ query: z.string().trim().min(2).max(160).refine(safeText) });
const resultsSchema = z.object({ pages: z.array(z.object({
  id: z.number().int().positive(), title: z.string(), description: z.string().nullable(),
})).max(5) });

export async function POST(request: Request, context: RouteContext<"/api/conversation-research/[id]">) {
  const account = await accountRequest(request);
  if (account instanceof Response) return account;
  const { database, owner } = account;
  const { id } = await context.params;
  if (!z.uuid().safeParse(id).success) return json({ error: "Conversation not found." }, 404);
  const body = await readJson(request);
  if (body instanceof Response) return body;
  const parsed = requestSchema.safeParse(body.input);
  if (!parsed.success) return json({ error: "Enter 2 to 160 characters to search Wikipedia." }, 400);
  const activeChat = `SELECT chat.id FROM echo_conversation AS chat JOIN echo_conversation AS root
    ON root.owner_id = chat.owner_id AND root.id = COALESCE(chat.root_id, chat.id)
    WHERE chat.owner_id = $1 AND chat.id = $2 AND chat.state = 'active' AND root.state = 'active'`;
  if (!(await database.query(activeChat, [owner, id])).rowCount) return json({ error: "Active conversation not found." }, 404);

  const minute = Date.now();
  const allowance = await database.query(`INSERT INTO "rateLimit" (id, key, count, "lastRequest")
    VALUES ($1, $1, 1, $2) ON CONFLICT (key) DO UPDATE SET
      count = CASE WHEN "rateLimit"."lastRequest" <= $2::bigint - 60000 THEN 1 ELSE "rateLimit".count + 1 END,
      "lastRequest" = CASE WHEN "rateLimit"."lastRequest" <= $2::bigint - 60000 THEN $2 ELSE "rateLimit"."lastRequest" END
    WHERE "rateLimit"."lastRequest" <= $2::bigint - 60000 OR "rateLimit".count < 6 RETURNING count`, [`echo-wikipedia:${owner}`, minute]);
  if (!allowance.rowCount) return json({ error: "Too many Wikipedia searches. Try again in a minute." }, 429);
  const { rows: [activity] } = await database.query<{ id: string }>(`INSERT INTO echo_wikipedia_lookup (owner_id, conversation_id)
    SELECT $1, id FROM (${activeChat}) AS active RETURNING id`, [owner, id]);
  if (!activity) return json({ error: "Active conversation not found." }, 404);

  const url = new URL("https://en.wikipedia.org/w/rest.php/v1/search/page");
  url.search = new URLSearchParams({ q: parsed.data.query, limit: "5" }).toString();
  const pages = await fetch(url, {
    headers: { "User-Agent": "EchoAssistant/0.1 (https://github.com/brysoncoding/verityam-ai-assisant)", Accept: "application/json" },
    cache: "no-store", redirect: "error", signal: AbortSignal.any([request.signal, AbortSignal.timeout(8000)]),
  }).then(async (response) => response.ok ? resultsSchema.safeParse(await response.json()).data?.pages : undefined)
    .catch(() => undefined);
  await database.query(`UPDATE echo_wikipedia_lookup SET outcome = $3, matches = $4 WHERE owner_id = $1 AND id = $2`,
    [owner, activity.id, pages ? "completed" : "failed", pages?.length ?? null]);
  if (!pages) return json({ error: "Wikipedia didn’t return results. Try again later." }, 502);
  return json({ results: pages.map(({ id, title, description }) => ({
    url: `https://en.wikipedia.org/?curid=${id}`, title: title.slice(0, 180).toWellFormed(),
    description: description?.slice(0, 300).toWellFormed() ?? "",
  })) });
}
