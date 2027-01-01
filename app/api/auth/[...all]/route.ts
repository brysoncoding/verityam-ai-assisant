import { auth } from "../../../lib/auth";

export const runtime = "nodejs";

async function handleAuth(request: Request) {
  if (!auth) {
    return Response.json({ error: "Echo accounts are not configured." }, {
      status: 503,
      headers: { "Cache-Control": "no-store" },
    });
  }
  return auth.handler(request);
}

export { handleAuth as GET, handleAuth as POST };
