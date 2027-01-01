import { auth, database } from "./auth";

export const noStore = { "Cache-Control": "no-store" };
export const maxBodyBytes = 1024 * 1024;
export const safeText = (value: string) => !value.includes("\0") && value.isWellFormed();

export function privateJson(value: unknown, status = 200) {
  return Response.json(value, { status, headers: noStore });
}

export async function accountRequest(request: Request) {
  if (!auth || !database) return privateJson({ error: "Echo accounts are not configured." }, 503);
  const reading = request.method === "GET" || request.method === "HEAD";
  if (!reading && request.headers.get("origin") !== new URL(auth.options.baseURL as string).origin) {
    return privateJson({ error: "Use the Echo app to change account data." }, 403);
  }
  const session = await auth.api.getSession({ headers: request.headers, query: { disableRefresh: true } });
  if (!session) return privateJson({ error: "Sign in to use account data." }, 401);
  const owner = session.user.id;
  const expectedAccount = request.headers.get("x-echo-account");
  if (expectedAccount !== null && expectedAccount !== owner) {
    return privateJson({ error: "Your Echo account changed. Reopen the page before continuing." }, 401);
  }
  return { owner, database, reading, user: session.user };
}

export async function readJson(request: Request) {
  if (request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() !== "application/json" || !request.body) {
    return privateJson({ error: "Send a JSON request body." }, 415);
  }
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
        return privateJson({ error: "This write is too large." }, 413);
      }
      value += decoder.decode(chunk.value, { stream: true });
    }
    return { input: JSON.parse(value + decoder.decode()) as unknown };
  } catch {
    return privateJson({ error: "Invalid JSON request." }, 400);
  } finally {
    reader.releaseLock();
  }
}
