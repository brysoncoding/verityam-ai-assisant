import { auth } from "../../../lib/auth";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const headers = { "Cache-Control": "no-store" };
  if (!auth) {
    return Response.json({ error: "Echo accounts are not configured." }, { status: 503, headers });
  }

  const session = await auth.api.getSession({ headers: request.headers, query: { disableRefresh: true } });
  if (!session) {
    return Response.json({ error: "Sign in to export your account." }, { status: 401, headers });
  }

  const { id, name, email, emailVerified, image, createdAt, updatedAt } = session.user;
  return Response.json({ profile: { id, name, email, emailVerified, image, createdAt, updatedAt } }, {
    headers: { ...headers, "Content-Disposition": 'attachment; filename="echo-account.json"' },
  });
}
