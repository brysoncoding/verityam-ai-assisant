import { z } from "zod";
import { accountRequest, privateJson as json, readJson } from "../../../lib/account-request";

export const runtime = "nodejs";

const preferences = z.strictObject({ suggest: z.boolean() });

export async function PUT(request: Request) {
  const account = await accountRequest(request);
  if (account instanceof Response) return account;
  const body = await readJson(request);
  if (body instanceof Response) return body;
  const parsed = preferences.safeParse(body.input);
  if (!parsed.success) return json({ error: "Choose whether Echo should suggest memories." }, 400);
  await account.database.query(`INSERT INTO echo_memory_preferences (owner_id, suggest) VALUES ($1, $2)
    ON CONFLICT (owner_id) DO UPDATE SET suggest = EXCLUDED.suggest`, [account.owner, parsed.data.suggest]);
  return json(parsed.data);
}
