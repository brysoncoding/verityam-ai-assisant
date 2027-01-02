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
const stylePath = "/api/account/reply-style";
const balanced = { humor: "balanced", energy: "balanced", formality: "balanced", detail: "balanced" };
const customStyle = { humor: "less", energy: "more", formality: "more", detail: "less" };
const saveStyle = { method: "PUT", body: customStyle, cookie: alice };
assert.equal((await request(stylePath)).status, 401);
assert.equal((await request(stylePath, { ...saveStyle, from: "https://different.example" })).status, 403);
assert.equal((await request(stylePath, { ...saveStyle, cookie: bob, expectedAccount: profile.id })).status, 401);
assert.equal((await request(stylePath, { ...saveStyle, body: { ...customStyle, humor: "unrecognized" } })).status, 400);
assert.deepEqual(await (await request(stylePath, saveStyle)).json(), { style: customStyle });
assert.deepEqual(await (await request(stylePath, { cookie: alice })).json(), { style: customStyle });
assert.deepEqual(await (await request(stylePath, { cookie: bob })).json(), { style: balanced });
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
const delayed = await change(append);
assert.equal(delayed.status, 200, "a delayed retry still succeeds after a newer change");
assert.equal((await delayed.json()).conversation.revision, 3);
assert.equal((await change({ ...append, revision: 3, append: [{ ...reply, id: randomUUID() }] })).status, 409,
  "a previous write ID cannot authorize a different update at the current revision");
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

const revised = { id: randomUUID(), role: "assistant", content: "Cluster by depth and time of day." };
const branchId = randomUUID();
const fork = { method: "POST", cookie: alice, body: { id: branchId, revision: 6, through: question.id, append: [revised] } };
assert.equal((await request(`${detail}/fork`, { ...fork, cookie: bob })).status, 404);
assert.equal((await request(`${detail}/fork`, { ...fork, body: { ...fork.body, revision: 5 } })).status, 409);
assert.equal((await request(`${detail}/fork`, { ...fork, body: { ...fork.body, through: randomUUID() } })).status, 400);
assert.equal((await request(`${detail}/fork`, fork)).status, 201);
assert.equal((await request(`${detail}/fork`, fork)).status, 200);
const branch = async (id) => (await (await request(`${root}/${id}`, { cookie: alice })).json()).conversation;
assert.deepEqual((await branch(id)).messages, [question, reply]);
assert.deepEqual((await branch(branchId)).messages, [question, revised]);

const nestedId = randomUUID();
assert.equal((await request(`${root}/${branchId}/fork`, {
  method: "POST", cookie: alice, body: { id: nestedId, revision: 1, through: revised.id },
})).status, 201);
assert.equal((await request(`${detail}/branches`, { cookie: bob })).status, 404);
const { branches } = await (await request(`${detail}/branches`, { cookie: alice })).json();
assert.deepEqual(branches.map(({ id, rootId, sourceId }) => [id, rootId, sourceId]), [[branchId, id, id], [nestedId, id, branchId]]);
assert.deepEqual((await list("state=active")).map(({ id }) => id), [id]);

const promotedId = randomUUID();
const promote = { method: "POST", cookie: alice, body: { id: promotedId, revision: 1 } };
assert.equal((await request(`${root}/${nestedId}/promote`, promote)).status, 201);
assert.equal((await request(`${root}/${nestedId}/promote`, promote)).status, 200);
assert.equal((await branch(promotedId)).rootId, null);
assert.deepEqual((await branch(promotedId)).messages, [question, revised]);
assert.deepEqual((await list("state=active")).map(({ id }) => id), [id, promotedId]);

const updateBranch = (body, cookie = alice) => request(`${root}/${branchId}`, { method: "PATCH", cookie, body });
const followup = { id: randomUUID(), role: "user", content: "Compare the early morning stations." };
assert.equal((await updateBranch({ revision: 1, writeId: randomUUID(), append: [followup] })).status, 200);
const remove = { revision: 2, writeId: randomUUID(), removeMessageId: revised.id };
assert.equal((await updateBranch(remove, bob)).status, 404);
assert.equal((await updateBranch({ ...remove, revision: 1 })).status, 409);
assert.equal((await updateBranch({ ...remove, removeMessageId: reply.id })).status, 409);
assert.equal((await updateBranch(remove)).status, 200);
assert.equal((await updateBranch(remove)).status, 200, "the same deletion can be retried");
assert.deepEqual((await branch(branchId)).messages, [question, followup]);
assert.equal((await branch(branchId)).revision, 3);
assert.deepEqual((await branch(nestedId)).messages, [question, revised]);

const projects = "/api/projects";
const projectId = randomUUID();
const foreignProjectId = randomUUID();
const project = { id: projectId, name: "Marine research", description: "Tides and salinity", instructions: "Group readings by station.", icon: "compass", color: "#17815b" };
assert.equal((await request(projects)).status, 401);
assert.equal((await request(projects, { method: "POST", cookie: alice, body: project })).status, 201);
assert.equal((await request(projects, { method: "POST", cookie: bob, body: { id: foreignProjectId, name: "Bob's workspace" } })).status, 201);
const projectDetail = `${projects}/${projectId}`;
assert.equal((await request(projectDetail, { cookie: bob })).status, 404);
assert.equal((await request(projectDetail, { method: "PATCH", cookie: bob, body: { revision: 1, name: "Changed" } })).status, 404);
const updateProject = await request(projectDetail, { method: "PATCH", cookie: alice, body: { revision: 1, description: "Tides and kelp" } });
assert.equal(updateProject.status, 200);
assert.equal((await updateProject.json()).project.instructions, project.instructions);
assert.equal((await request(projectDetail, { method: "PATCH", cookie: alice, body: { revision: 1, instructions: "Stale" } })).status, 409);
const projectSearch = await (await request(`${projects}?q=KELP`, { cookie: alice })).json();
assert.deepEqual(projectSearch.projects.map(({ id }) => id), [projectId]);
assert.equal(Object.hasOwn(projectSearch.projects[0], "instructions"), false);

assert.equal((await change({ revision: 6, writeId: randomUUID(), projectId: foreignProjectId })).status, 409);
assert.equal((await change({ revision: 6, writeId: randomUUID(), projectId })).status, 200);
assert.equal((await branch(id)).projectId, projectId);
assert.equal((await request(`${root}/${nestedId}`, { method: "PATCH", cookie: alice, body: { revision: 1, writeId: randomUUID(), projectId } })).status, 409);
assert.deepEqual((await list(`project=${projectId}`)).map(({ id }) => id), [id]);
assert.deepEqual((await list("project=none")).map(({ id }) => id), [promotedId]);
assert.equal((await change({ revision: 7, writeId: randomUUID(), projectId: null })).status, 200);
assert.deepEqual(await list(`project=${projectId}`), []);
console.log("Conversation and project APIs passed: account isolation, history, exports, recovery, retries, forks, promotion, and project assignment.");

const memoryPath = "/api/memories";
const preference = (cookie) => request(memoryPath, { cookie }).then((result) => result.json());
const suggest = { method: "PUT", cookie: alice, body: { suggest: true } };
assert.equal((await preference(alice)).suggest, false);
assert.equal((await request(`${memoryPath}/preferences`, { ...suggest, from: "https://different.example" })).status, 403);
assert.equal((await request(`${memoryPath}/preferences`, { ...suggest, body: { suggest: "true" } })).status, 400);
assert.equal((await request(`${memoryPath}/preferences`, suggest)).status, 200);
assert.equal((await preference(alice)).suggest, true);
assert.equal((await preference(bob)).suggest, false);
assert.deepEqual((await preference(alice)).memories, [], "enabling suggestions does not save a memory");
const addMemory = (scope, content, cookie = alice, id = randomUUID()) => request(memoryPath, {
  method: "POST", cookie, body: { id, scope, content },
});
const scope = { kind: "project", id: projectId };
const [personal, projectMemory, chatMemory, foreignMemory] = await Promise.all([
  addMemory({ kind: "personal" }, "Private chart preference"),
  addMemory(scope, "Report measurements in knots"),
  addMemory({ kind: "conversation", id }, "Root transcript only"),
  addMemory({ kind: "personal" }, "Bob’s private note", bob),
].map(async (response) => {
  const result = await response;
  assert.equal(result.status, 201);
  return (await result.json()).memory;
}));
assert.equal((await addMemory(scope, projectMemory.content, alice, projectMemory.id)).status, 200);
assert.equal((await addMemory(scope, "Different content", alice, projectMemory.id)).status, 409);
assert.equal((await addMemory(scope, "Wrong owner", bob)).status, 404);
assert.equal((await addMemory({ kind: "conversation", id }, "Wrong owner", bob)).status, 404);
const memoriesFor = async (chat) => (await (await request(`${memoryPath}?conversationId=${chat}`, { cookie: alice })).json()).memories;
assert.deepEqual((await memoriesFor(id)).map(({ id }) => id).sort(), [personal.id, chatMemory.id].sort());
assert.deepEqual((await memoriesFor(nestedId)).map(({ id }) => id), [personal.id]);
assert.equal((await request(`${memoryPath}/${personal.id}`, { cookie: bob })).status, 404);
const reviseMemory = (method, body, cookie = alice) => request(`${memoryPath}/${personal.id}`, { method, body, cookie });
assert.equal((await reviseMemory("PATCH", { revision: 1, content: "Private chart colors" })).status, 200);
assert.equal((await reviseMemory("DELETE", { revision: 1 })).status, 409);
assert.equal((await reviseMemory("DELETE", { revision: 2 }, bob)).status, 404);
assert.equal((await reviseMemory("DELETE", { revision: 2 })).status, 200);
assert.equal((await request(`${memoryPath}/${personal.id}`, { cookie: alice })).status, 404);

const libraryExport = "/api/account/export?include=library";
assert.equal((await request(libraryExport)).status, 401);
const download = await request(libraryExport, { cookie: alice });
assert.equal(download.status, 200);
assert.equal(download.headers.get("content-disposition"), 'attachment; filename="echo-library.json"');
assert.equal(download.headers.get("cache-control"), "no-store");
const library = await download.json();
assert.equal(library.profile.id, profile.id);
assert.deepEqual(library.replyStyle, customStyle);
assert.deepEqual(library.memoryPreferences, { suggest: true });
assert.deepEqual(library.conversations.map(({ id }) => id).sort(), [id, branchId, nestedId, promotedId].sort());
assert.deepEqual(library.conversations.find((chat) => chat.id === id).messages, [question, reply]);
assert.deepEqual(library.projects.map(({ id, instructions }) => [id, instructions]), [[projectId, project.instructions]]);
assert.deepEqual(library.memories.map(({ id }) => id).sort(), [projectMemory.id, chatMemory.id].sort());
const foreignLibrary = await (await request(libraryExport, { cookie: bob })).json();
assert.deepEqual(foreignLibrary.replyStyle, balanced);
assert.deepEqual(foreignLibrary.memoryPreferences, { suggest: false });
assert.deepEqual(foreignLibrary.conversations, []);
assert.deepEqual(foreignLibrary.projects.map(({ id }) => id), [foreignProjectId]);
assert.deepEqual(foreignLibrary.memories.map(({ id }) => id), [foreignMemory.id]);

const searchWikipedia = (body, cookie = alice, chat = id) => request(`/api/conversation-research/${chat}`, { method: "POST", body, cookie });
const topic = { query: "tide" };
assert.equal((await searchWikipedia(topic, "")).status, 401);
assert.equal((await searchWikipedia(topic, bob)).status, 404);
assert.equal((await searchWikipedia({ ...topic, url: "https://example.test/" })).status, 400);
assert.equal((await searchWikipedia({ query: "  x  " })).status, 400);
const toolActivity = async (chat, cookie = alice) => (await request(`${root}/${chat}/activity`, { cookie })).json();
assert.deepEqual((await toolActivity(id)).searches, []);
if (process.env.ECHO_TEST_WIKIPEDIA === "1") {
  const beforeSearch = await branch(id);
  const response = await searchWikipedia(topic);
  assert.equal(response.status, 200, "public Wikipedia search");
  assert.equal(response.headers.get("cache-control"), "no-store");
  const { results } = await response.json();
  assert.ok(results.some(({ title, url }) => title === "Tide" && url === "https://en.wikipedia.org/?curid=30718"));
  assert.ok(results.length <= 5 && results.every(({ url }) => new URL(url).origin === "https://en.wikipedia.org"));
  const { searches: [entry] } = await toolActivity(id);
  assert.deepEqual({ ...entry, id: null, createdAt: null }, { id: null, createdAt: null, outcome: "completed", matches: results.length });
  assert.deepEqual((await toolActivity(branchId)).searches, []);
  assert.equal((await request(`${detail}/activity`, { cookie: bob })).status, 404);
  assert.deepEqual(await branch(id), beforeSearch);
  assert.deepEqual((await (await request(libraryExport, { cookie: alice })).json()).wikipediaLookups, [{ ...entry, conversationId: id }]);
}

const feedback = { revision: (await branch(id)).revision, writeId: randomUUID(), replyFeedback: { messageId: reply.id, rating: "helpful" } };
assert.equal((await request(detail, { method: "PATCH", cookie: bob, body: feedback })).status, 404);
assert.equal((await change({ ...feedback, revision: feedback.revision - 1 })).status, 409);
assert.equal((await change({ ...feedback, replyFeedback: { ...feedback.replyFeedback, messageId: question.id } })).status, 409);
assert.equal((await change({ ...feedback, removeMessageId: question.id })).status, 400);
assert.equal((await change(feedback)).status, 200);
assert.equal((await change(feedback)).status, 200);
const rated = await branch(id);
assert.equal(rated.revision, feedback.revision + 1);
assert.deepEqual(rated.messages, [question, { ...reply, feedback: "helpful" }]);
const feedbackForkId = randomUUID();
assert.equal((await request(`${detail}/fork`, { ...fork, body: { id: feedbackForkId, revision: rated.revision, through: reply.id } })).status, 201);
assert.deepEqual((await branch(feedbackForkId)).messages, [question, reply]);
assert.equal((await change({ revision: rated.revision, writeId: randomUUID(), replyFeedback: { messageId: reply.id, rating: null } })).status, 200);
assert.deepEqual((await branch(id)).messages, [question, reply]);

if (process.env.ECHO_TEST_ACCOUNT_REPLIES === "1") {
  const question = (content) => ({ id: randomUUID(), role: "user", content });
  const associated = question("Summarize the harbor survey. fixture memory");
  const plain = question("Summarize the coastal survey. fixture style");
  const stopped = question("pause fixture");
  const failed = question("fixture error");
  const fallback = question("fixture error, use the disclosed backup");
  const coding = question("Explain this code sample.");
  const partial = question("fixture partial");
  const dual = process.env.ECHO_TEST_MODEL_ROUTING === "1";
  const [withProject, withoutProject, interrupted, unavailable, backup, code, truncated] = await Promise.all([
    associated, plain, stopped, failed, ...(dual ? [fallback, coding, partial] : []),
  ].map(async (message) => {
    const id = randomUUID();
    assert.equal((await request(root, { method: "POST", cookie: alice, body: { id, messages: [message] } })).status, 201);
    return id;
  }));
  assert.equal((await request(`${root}/${withProject}`, { method: "PATCH", cookie: alice,
    body: { revision: 1, writeId: randomUUID(), projectId } })).status, 200);
  const branchId = randomUUID();
  assert.equal((await request(`${root}/${withProject}/fork`, { method: "POST", cookie: alice,
    body: { id: branchId, revision: 2, through: associated.id } })).status, 201);
  const replyBody = (messageId, revision = 1) => ({ messageId, revision, replyId: randomUUID(), choice: "groq-reasoning", providers: ["Groq"] });
  const generate = (id, body, cookie = alice) => request(`/api/conversation-reply/${id}`, { method: "POST", body, cookie });
  const framesOf = async (reply) => (await reply.text()).trim().split("\n").map((frame) => JSON.parse(frame));
  const ref = ({ id, revision }) => ({ id, revision });
  assert.deepEqual((await memoriesFor(branchId)).map(({ id }) => id), [projectMemory.id]);
  const scoped = { ...replyBody(associated.id), memories: [ref(projectMemory)] };
  assert.equal((await generate(branchId, scoped, bob)).status, 404);
  assert.equal((await generate(branchId, replyBody(plain.id))).status, 409);
  const privateNote = { id: randomUUID(), scope, content: "Keep this test note out of provider requests.", privateOnly: true };
  const savePrivate = (body) => request(memoryPath, { method: "POST", cookie: alice, body });
  const privateResponse = await savePrivate(privateNote);
  assert.equal(privateResponse.status, 201);
  const { memory: protectedMemory } = await privateResponse.json();
  assert.equal(protectedMemory.privateOnly, true);
  assert.equal((await savePrivate({ ...privateNote, privateOnly: false })).status, 409);
  assert.equal((await generate(branchId, { ...scoped, memories: [ref(protectedMemory)] })).status, 409);
  assert.ok((await memoriesFor(branchId)).some(({ id, privateOnly }) => id === protectedMemory.id && privateOnly));
  for (const invalid of [ref(chatMemory), ref(foreignMemory), { ...ref(projectMemory), revision: 2 }]) {
    assert.equal((await generate(branchId, { ...scoped, memories: [invalid] })).status, 409);
  }
  assert.equal((await generate(withoutProject, { ...replyBody(plain.id), memories: [ref(projectMemory)] })).status, 409);
  for (const [id, input, expected] of [[branchId, scoped, "correct scoped memory."],
    [withoutProject, replyBody(plain.id), "correct reply style."]]) {
    const reply = await generate(id, input);
    assert.equal(reply.status, 200);
    const frames = await framesOf(reply);
    assert.deepEqual(frames[0], { provider: "Groq", model: "openai/gpt-oss-120b" });
    assert.equal(frames.map(({ text }) => text ?? "").join(""), `Fixture reply: ${expected}`);
    assert.deepEqual(frames.at(-1), { saved: true });
    assert.deepEqual((await (await generate(id, input)).json()), { saved: true });
    assert.equal((await branch(id)).messages.length, 2);
  }
  const abort = await generate(interrupted, replyBody(stopped.id));
  const reader = abort.body.getReader();
  await reader.read();
  await reader.cancel();
  const error = await generate(unavailable, replyBody(failed.id));
  const failedFrames = await framesOf(error);
  assert.match(failedFrames.at(-1).error, /couldn’t finish the reply/);
  assert.deepEqual(failedFrames.filter(({ provider }) => provider).map(({ provider }) => provider), ["Groq"]);
  if (dual) {
    const auto = { ...replyBody(fallback.id), choice: "everyday", providers: ["Groq", "OpenAI"] };
    assert.equal((await generate(backup, { ...auto, providers: ["Groq"] })).status, 409);
    assert.equal((await generate(backup, { ...auto, choice: "constructor" })).status, 400);
    const frames = await framesOf(await generate(backup, auto));
    assert.deepEqual(frames.filter(({ provider }) => provider), [
      { provider: "Groq", model: "openai/gpt-oss-20b" },
      { provider: "OpenAI", model: "gpt-4.1-mini", fallback: true },
    ]);
    assert.deepEqual(frames.at(-1), { saved: true });
    assert.deepEqual((await branch(backup)).messages[1].generatedBy, { provider: "OpenAI", model: "gpt-4.1-mini" });
    const direct = await framesOf(await generate(code, { ...replyBody(coding.id), choice: "coding", providers: ["OpenAI", "Groq"] }));
    assert.deepEqual(direct[0], { provider: "OpenAI", model: "gpt-4.1-mini" });
    assert.deepEqual(direct.at(-1), { saved: true });
    const incomplete = await framesOf(await generate(truncated, { ...auto, ...replyBody(partial.id), choice: auto.choice, providers: auto.providers }));
    assert.ok(incomplete.some(({ text }) => text));
    assert.ok(incomplete.at(-1).error);
    assert.deepEqual(incomplete.filter(({ provider }) => provider).map(({ provider }) => provider), ["Groq"]);
    assert.deepEqual((await branch(truncated)).messages, [partial]);
  }
  assert.deepEqual((await branch(withProject)).messages, [associated]);
  assert.deepEqual((await branch(unavailable)).messages, [failed]);
  await delay(6000);
  assert.deepEqual((await branch(interrupted)).messages, [stopped]);
  const history = Array.from({ length: 27 }, (_, index) => question(`History turn ${index}`));
  const newest = question("fixture context review");
  const contextChat = randomUUID();
  const contextRequest = { ...replyBody(newest.id), excluded: [history[26].id], recalled: [history[0].id], taskNote: "Only report tidal range" };
  assert.equal((await request(root, { method: "POST", cookie: bob, body: { id: contextChat, messages: [...history, newest] } })).status, 201);
  assert.equal((await generate(contextChat, { ...contextRequest, excluded: [newest.id] }, bob)).status, 400);
  assert.equal((await generate(contextChat, { ...contextRequest, recalled: [newest.id] }, bob)).status, 400);
  const summaryRequest = { ...contextRequest, purpose: "summary", taskNote: "" };
  assert.equal((await generate(contextChat, summaryRequest)).status, 404);
  assert.equal((await generate(contextChat, { ...summaryRequest, revision: 2 }, bob)).status, 409);
  assert.equal((await generate(contextChat, { ...summaryRequest, taskNote: "Do not send this as summary context" }, bob)).status, 400);
  const summarized = await generate(contextChat, summaryRequest, bob);
  assert.equal(summarized.status, 200);
  assert.deepEqual(await summarized.json(), { summary: "Fixture summary of reviewed turns." });
  const afterSummary = (await (await request(`${root}/${contextChat}`, { cookie: bob })).json()).conversation;
  assert.equal(afterSummary.revision, 1);
  assert.deepEqual(afterSummary.messages, [...history, newest]);
  const contextFrames = await framesOf(await generate(contextChat, contextRequest, bob));
  assert.match(contextFrames.map(({ text }) => text ?? "").join(""), /correct reviewed context/);
  const persisted = (await (await request(`${root}/${contextChat}`, { cookie: bob })).json()).conversation.messages;
  assert.deepEqual(persisted.slice(0, -1), [...history, newest]);
  assert.equal(JSON.stringify(persisted).includes(contextRequest.taskNote), false);
  console.log("Account replies passed: real stream protocol with local provider, inherited project scope, replay, stop, failure and unchanged original.");
}

if (process.env.ECHO_TEST_PROJECT_FILES === "1") {
  const files = `/api/project-files/${projectId}`;
  const fileId = randomUUID();
  const file = `${files}/${fileId}`;
  const name = "Station élan.txt";
  const sample = Buffer.from("East station\r\nSalinity: 31‰\n");
  const upload = (body, { path = file, cookie = alice, filename = name, from = origin } = {}) => fetch(
    `${origin}${path}?${new URLSearchParams({ name: filename })}`,
    { method: "PUT", headers: { Origin: from, Cookie: cookie, "Content-Type": "application/octet-stream" }, body },
  );
  assert.equal((await request(files)).status, 401);
  assert.equal((await request(files, { cookie: bob })).status, 404);
  assert.equal((await upload(sample, { cookie: bob })).status, 404);
  assert.equal((await upload(sample, { from: "https://different.example" })).status, 403);
  assert.equal((await upload(sample, { filename: "../record.txt" })).status, 400);
  assert.equal((await upload(Buffer.from([0xff, 0xfe]))).status, 400);
  const limit = 2 * 1024 * 1024;
  assert.equal((await upload(Buffer.alloc(limit + 1, 65))).status, 413);
  const responses = await Promise.all([upload(sample), upload(sample)]);
  assert.deepEqual(responses.map(({ status }) => status).sort(), [200, 201]);
  assert.equal((await upload(Buffer.from("Changed content"))).status, 409);
  const listing = await (await request(files, { cookie: alice })).json();
  assert.deepEqual(listing.files.map(({ id, name, byteLength }) => [id, name, byteLength]), [[fileId, name, sample.length]]);
  assert.equal(Object.hasOwn(listing.files[0], "object_key"), false);
  const sibling = randomUUID();
  assert.equal((await request(projects, { method: "POST", cookie: alice, body: { id: sibling, name: "Sibling project" } })).status, 201);
  assert.equal((await request(`/api/project-files/${sibling}/${fileId}`, { cookie: alice })).status, 404);
  assert.equal((await request(file, { cookie: bob })).status, 404);
  if (process.env.ECHO_TEST_INDEX_FILES === "1") {
    const siblingFile = `/api/project-files/${sibling}/${randomUUID()}`;
    assert.equal((await upload(Buffer.from("Salinity measurements in the western basin."), { path: siblingFile, filename: "Basin.txt" })).status, 201);
    const search = (project, q, cookie = alice) => request(`/api/project-files/${project}?${new URLSearchParams({ q })}`, { cookie });
    assert.deepEqual((await (await search(projectId, "salinity")).json()).files, []);
    assert.match(process.env.DATABASE_URL ?? "", /^postgresql:\/\/[^@]+@localhost:\d+\/echo_[a-z_]+_test\?/);
    assert.match(process.env.ECHO_FILES_ENDPOINT ?? "", /^http:\/\/127\.0\.0\.1:\d+$/);
    execFileSync(process.execPath, ["scripts/index-project-files.mjs"]);
    const results = (await (await search(projectId, "salinity")).json()).files;
    assert.deepEqual(results.map(({ id }) => id), [fileId]);
    assert.match(results[0].excerpt, /East station.*\r?\nSalinity: 31‰/);
    assert.deepEqual((await (await search(sibling, "salinity")).json()).files.map(({ name }) => name), ["Basin.txt"]);
    assert.equal((await search(projectId, "salinity", bob)).status, 404);
    if (process.env.ECHO_TEST_ACCOUNT_REPLIES === "1") {
      const chat = randomUUID();
      const message = { id: randomUUID(), role: "user", content: "Salinity fixture source check" };
      assert.equal((await request(root, { method: "POST", cookie: alice, body: { id: chat, messages: [message] } })).status, 201);
      assert.equal((await request(`${root}/${chat}`, { method: "PATCH", cookie: alice,
        body: { projectId, revision: 1, writeId: randomUUID() } })).status, 200);
      const replyId = randomUUID();
      const lookupInput = { revision: 2, messageId: message.id, replyId, choice: "groq-reasoning", providers: ["Groq"] };
      const activity = `${root}/${chat}/activity`;
      assert.equal((await request(`${root}/${chat}`, { cookie: alice }).then((result) => result.json())).conversation.replyProjectId, projectId);
      assert.equal((await request(`/api/conversation-reply/${chat}`, { method: "POST", cookie: alice,
        body: { ...lookupInput, fileProjectId: sibling } })).status, 409);
      assert.deepEqual((await (await request(activity, { cookie: alice })).json()).lookups, []);
      const reply = await request(`/api/conversation-reply/${chat}`, { method: "POST", cookie: alice,
        body: { ...lookupInput, fileProjectId: projectId } });
      assert.equal(reply.status, 200);
      assert.match(await reply.text(), /correct source excerpt/);
      assert.equal((await request(activity, { cookie: bob })).status, 404);
      const { lookups } = await (await request(activity, { cookie: alice })).json();
      assert.deepEqual(lookups.map(({ projectName, matches }) => ({ projectName, matches })), [{ projectName: project.name, matches: 1 }]);
      assert.deepEqual(Object.keys(lookups[0]).sort(), ["createdAt", "id", "matches", "projectName"]);
      const forkId = randomUUID();
      assert.equal((await request(`${root}/${chat}/fork`, { method: "POST", cookie: alice,
        body: { id: forkId, revision: 3, through: replyId } })).status, 201);
      assert.deepEqual((await branch(forkId)).messages[1].sources, [{ projectId, fileId, name }]);
      assert.deepEqual((await branch(forkId)).messages[1].generatedBy, { provider: "Groq", model: "openai/gpt-oss-120b" });
    }
    assert.equal((await request(siblingFile, { method: "DELETE", cookie: alice })).status, 204);
  }
  assert.equal((await request(file, { method: "DELETE", cookie: bob })).status, 404);
  const downloaded = await request(file, { cookie: alice });
  assert.equal(downloaded.status, 200);
  assert.equal(downloaded.headers.get("cache-control"), "no-store");
  assert.match(downloaded.headers.get("content-disposition"), /filename\*=UTF-8''Station%20%C3%A9lan.txt/);
  assert.deepEqual(Buffer.from(await downloaded.arrayBuffer()), sample);
  assert.equal((await request(file, { method: "DELETE", cookie: alice })).status, 204);
  assert.equal((await request(file, { cookie: alice })).status, 404);
  assert.deepEqual((await (await request(files, { cookie: alice })).json()).files, []);
  console.log("Project files passed: project isolation, validation, concurrent upload replay, exact download and removal.");
}
