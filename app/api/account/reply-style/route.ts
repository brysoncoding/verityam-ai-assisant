import { accountRequest, privateJson as json, readJson } from "../../../lib/account-request";
import { defaultReplyStyle, replyStyle } from "../../../lib/reply-style";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const account = await accountRequest(request);
  if (account instanceof Response) return account;
  const { rows: [row] } = await account.database.query("SELECT style FROM echo_reply_style WHERE owner_id = $1", [account.owner]);
  return json({ style: replyStyle.safeParse(row?.style).data ?? defaultReplyStyle });
}

export async function PUT(request: Request) {
  const account = await accountRequest(request);
  if (account instanceof Response) return account;
  const body = await readJson(request);
  if (body instanceof Response) return body;
  const parsed = replyStyle.safeParse(body.input);
  if (!parsed.success) return json({ error: "Choose a supported level for each reply style setting." }, 400);
  await account.database.query(`INSERT INTO echo_reply_style (owner_id, style) VALUES ($1, $2)
    ON CONFLICT (owner_id) DO UPDATE SET style = EXCLUDED.style`, [account.owner, JSON.stringify(parsed.data)]);
  return json({ style: parsed.data });
}
