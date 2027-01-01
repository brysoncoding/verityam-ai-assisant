import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";

const origin = new URL(process.env.ECHO_TEST_ORIGIN ?? "http://127.0.0.1:53002").origin;
assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/, "Run against an isolated local app and database");
const mailbox = process.env.ECHO_TEST_MAILBOX;
assert.ok(mailbox, "Set ECHO_TEST_MAILBOX to the disposable SMTP mailbox socket");
const root = "/api/conversations";

async function request(path, { method = "GET", body, cookie, from = origin, expectedAccount } = {}) {
  const headers = { ...(cookie ? { Cookie: cookie } : {}), ...(method === "GET" ? {} : { Origin: from }),
    ...(expectedAccount ? { "X-Echo-Account": expectedAccount } : {}) };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  return fetch(`${origin}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual" });
}

async function account() {
  const email = `${randomUUID()}@echo.test`;
  const password = randomUUID();
  const signedUp = await request("/api/auth/sign-up/email", {
    method: "POST", body: { email, password, name: "Conversation tester", callbackURL: "/account" },
  });
  assert.equal(signedUp.status, 200, "sign-up");
  let mail;
  for (let i = 0; !mail && i < 40; i++) {
    const results = JSON.parse(execFileSync("curl", ["-fsS", "--unix-socket", mailbox, "http://localhost/"], { encoding: "utf8" }));
    mail = results.find(({ to, text }) => to.includes(email) && text.startsWith("Verify your Echo email address: "));
    if (!mail) await delay(250);
  }
  assert.ok(mail, "verification email captured");
  const verify = new URL(mail.text.split(": ")[1].trim());
  assert.ok(verify.origin === origin, "verification stays local");
  assert.equal((await request(verify.pathname + verify.search)).status, 302, "verify email");
  const signedIn = await request("/api/auth/sign-in/email", { method: "POST", body: { email, password } });
  assert.equal(signedIn.status, 200, "sign-in");
  const token = signedIn.headers.getSetCookie().find((value) => value.startsWith("better-auth.session_token="));
  assert.ok(token, "session cookie issued");
  return token.split(";", 1)[0];
}

assert.equal((await request(root)).status, 401);
const alice = await account();
const bob = await account();
const id = randomUUID();
const detail = `${root}/${id}`;
const question = { id: randomUUID(), role: "user", content: "How can I cluster marine telemetry?" };
const reply = { id: randomUUID(), role: "assistant", content: "Keep the kelp observations separate." };
const create = { method: "POST", body: { id, messages: [question] }, cookie: alice };
assert.equal((await request(root, { ...create, from: "https://different.example" })).status, 403);
const { profile } = await (await request("/api/account/export", { cookie: alice })).json();
assert.equal((await request(root, { ...create, cookie: bob, expectedAccount: profile.id })).status, 401);
const created = await request(root, create);
assert.equal(created.status, 201);
assert.equal((await created.json()).conversation.title, question.content);
assert.equal((await request(root, create)).status, 200);
assert.equal((await request(detail, { cookie: bob })).status, 404);
assert.equal((await request(`${detail}?export=markdown`, { cookie: bob })).status, 404);
assert.equal((await request(detail, { method: "PATCH", cookie: bob, body: { revision: 1, writeId: randomUUID(), title: "Bob" } })).status, 404);
assert.deepEqual((await (await request(`${root}?q=marine`, { cookie: bob })).json()).conversations, []);

const append = { revision: 1, writeId: randomUUID(), append: [reply] };
const change = (body) => request(detail, { method: "PATCH", cookie: alice, body });
const duplicate = await Promise.all([change(append), change(append)]);
assert.deepEqual(duplicate.map(({ status }) => status), [200, 200]);
assert.equal((await change({ revision: 1, writeId: randomUUID(), title: "Stale write" })).status, 409);
assert.equal((await change({ revision: 2, writeId: randomUUID(), append: [reply] })).status, 409);
const racers = await Promise.all(["Tides", "Currents"].map((title) => change({ revision: 2, writeId: randomUUID(), title, saved: true, pinned: true })));
assert.deepEqual(racers.map(({ status }) => status).sort(), [200, 409]);
const winner = (await racers.find(({ ok }) => ok).json()).conversation.title;
const exported = await request(`${detail}?export=json`, { cookie: alice });
assert.equal(exported.headers.get("cache-control"), "no-store");
const saved = (await exported.json()).conversation;
assert.deepEqual(saved.messages, [question, reply]);
assert.equal(saved.title, winner);
assert.equal(saved.revision, 3);
assert.equal(saved.pinned, true);
const markdown = await (await request(`${detail}?export=markdown`, { cookie: alice })).text();
assert.equal(markdown, `# ${winner}\n\n## You\n\n${question.content}\n\n## Echo\n\n${reply.content}\n`);

const list = async (query) => (await (await request(`${root}?${query}`, { cookie: alice })).json()).conversations;
assert.deepEqual((await list("q=KELP&saved=true")).map(({ id }) => id), [id]);
for (const [revision, state] of [[3, "archived"], [4, "deleted"], [5, "active"]]) {
  const changed = await change({ revision, writeId: randomUUID(), state });
  assert.equal(changed.status, 200);
  assert.equal(Boolean((await changed.json()).conversation.deletedAt), state === "deleted");
  assert.deepEqual((await list(`state=${state}`)).map(({ id }) => id), [id]);
  if (state !== "active") assert.deepEqual(await list("state=active"), []);
}
assert.deepEqual((await (await request(detail, { cookie: alice })).json()).conversation.messages, [question, reply]);
console.log("Conversation API passed: ownership, replay and concurrent writes, history, exports, search, and recovery.");
