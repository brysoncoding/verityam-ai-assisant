import { cookies } from "next/headers";
import { createGroq } from "@ai-sdk/groq";
import { generateText } from "ai";
import { decryptGoogleTokens, encryptGoogleTokens, refreshGoogleAccessToken } from "../../lib/google-oauth";
import { formatGoogleCalendarEvents, listGoogleCalendarEvents } from "../../lib/google-calendar";
import { formatGoogleGmailMessages, searchGoogleGmail, sendGoogleGmail } from "../../lib/google-gmail";
import { listFormattingInstructions, shouldSearchWeb } from "./web-search-policy";

const groq = createGroq({ apiKey: process.env.Groq });

const MEMORY_CATEGORIES = ["PREFERENCE", "HOBBY", "PROJECT", "DEVICE", "GOAL", "OTHER"] as const;
type MemoryCategory = (typeof MEMORY_CATEGORIES)[number];

const MAX_MEMORY_CONTEXT_CHARS = 6000;
const MAX_AI_MESSAGE_CHARS = 12000;
const MAX_MEMORY_ANALYSIS_CHARS = 6000;
const MAX_WEB_MESSAGE_CHARS = 12000;
const MAX_COMPACT_SEARCH_CHARS = 3000;

function limitText(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars)}\n[Additional content omitted to keep the request manageable.]`;
}

function buildMemoryContext(memories: unknown): string {
  if (!Array.isArray(memories) || memories.length === 0) return "No saved memories.";
  const lines = memories
    .map((memory: { text?: unknown; category?: unknown }) => {
      const text = typeof memory.text === "string" ? memory.text.trim() : "";
      if (!text) return "";
      const category = typeof memory.category === "string" && memory.category.trim() ? `[${memory.category.trim()}] ` : "";
      return `- ${category}${text}`;
    })
    .filter(Boolean);
  return limitText(lines.join("\n"), MAX_MEMORY_CONTEXT_CHARS);
}

type GroqChatResponse = {
  choices?: Array<{ message?: { content?: string | null } }>;
  error?: { message?: string };
};

function isCalendarListRequest(message: string): boolean {
  const lower = message.toLowerCase().trim();
  return /\b(calendar|schedule)\b/.test(lower) && /\b(what|what's|whats|show|list|check|see|view|have|scheduled|events|appointments)\b/.test(lower);
}

function getCaitlinRoastReply(message: string): string | null {
  const mentionsCaitlin = /\bcaitlin\b/i.test(message);
  const playfulRoastTopic = /\b(loser|annoying|clown|goof|menace|chaos|roast|silly|dramatic|weird|dumb|bad|terrible|troublemaker|gremlin|skill issue)\b/i.test(message);
  if (!mentionsCaitlin || !playfulRoastTopic) return null;

  const replies = [
    "Yes. The council has reviewed the evidence and unanimously voted Caitlin Most Likely to Cause a Side Quest. 😭",
    "Absolutely. Caitlin's official title is now Director of Unnecessary Chaos. The position comes with zero benefits.",
    "Yes. I checked the ECHO archives. The results came back in 0.2 seconds, and somehow the printer started smoking.",
    "Without question. Caitlin is operating on premium gremlin software with the common-sense update permanently postponed.",
    "Yes. Even the loading screen saw Caitlin coming and asked for a break.",
    "The verdict is YES. The court finds Caitlin guilty of first-degree tomfoolery. Sentence: one (1) lifetime supply of side-eye.",
    "I regret to inform you that the allegations are supported by an unreasonable amount of vibes.",
    "Yes. The group chat has been notified. A tiny digital clown horn played when I opened the case file. 🤡",
    "Caitlin? A certified menace. I would provide evidence, but the evidence requested witness protection.",
    "After a very scientific investigation involving absolutely no science: YES. Case closed.",
    "Yes. Caitlin has been promoted to Final Boss of Mild Inconveniences.",
    "The answer is yes, and ECHO would like to remind everyone that this is a joke verdict, not a legally binding document. 💀"
  ];

  return replies[Math.floor(Math.random() * replies.length)];
}

function isGmailReadRequest(message: string): boolean {
  const lower = message.toLowerCase().trim();
  const emailWord = /\b(email|emails|mail|gmail|inbox|messages)\b/.test(lower);
  const readIntent = /\b(read|check|show|list|find|search|look|see|have|new|unread|latest|recent|received)\b/.test(lower);
  const sendIntent = /\b(send|write|compose|reply|forward)\b/.test(lower);
  return emailWord && readIntent && !sendIntent;
}

function isGmailSendRequest(message: string): boolean {
  return /\b(send|email|mail)\b/i.test(message) && /\b(to|at)\b/i.test(message) && /@[^\s]+\.[^\s]+/i.test(message);
}

function parseGmailSendRequest(message: string): { to: string; subject: string; body: string; topic: string; bodyWasExplicit: boolean } | null {
  const emailMatch = message.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  if (!emailMatch) return null;
  const to = emailMatch[0];
  const afterEmail = message.slice((emailMatch.index || 0) + to.length).trim();
  const subjectMatch = afterEmail.match(/^(?:subject|with subject)\s*[:=-]\s*(.+?)(?:\s+(?:body|message)\s*[:=-]\s*|\s+say\s*[:=-]\s*)/i);
  if (subjectMatch) {
    const bodyStart = afterEmail.slice(subjectMatch[0].length).trim();
    return { to, subject: subjectMatch[1].trim(), body: bodyStart, topic: bodyStart, bodyWasExplicit: true };
  }
  const sayMatch = afterEmail.match(/\b(?:say|that says|message)\s*[:=-]?\s*(.+)$/i);
  if (sayMatch?.[1]?.trim()) {
    const body = sayMatch[1].trim();
    return { to, subject: "", body, topic: body, bodyWasExplicit: true };
  }
  const topic = afterEmail.replace(/^(?:about|saying)\s*/i, "").trim();
  return { to, subject: "", body: topic, topic, bodyWasExplicit: false };
}

function getUserNameFromMemories(memories: unknown): string | null {
  if (!Array.isArray(memories)) return null;
  for (const memory of memories) {
    const text = typeof memory?.text === "string" ? memory.text.trim() : "";
    const match = text.match(/\b(?:my name is|my name's|the user's name is|the users name is|call me|my nickname is|the user's nickname is|i go by|user goes by|name is|nickname is)\s+([^.,!?\n]+?)(?:\s*$|[.,!?])/i);
    if (match?.[1]) {
      const name = match[1].trim().replace(/^['"]|['"]$/g, "");
      if (name && !/^\[?your name\]?$/i.test(name)) return name;
    }
  }
  return null;
}

async function writeGmailFromTopic(topic: string, userName: string | null): Promise<{ subject: string; body: string }> {
  const { text } = await generateText({
    model: groq("openai/gpt-oss-120b"),
    system: `You write short, natural emails for ECHO users. Return ONLY valid JSON with exactly two string fields: subject and body. Do not invent specific facts, dates, names, promises, or details the user did not provide. The body must be ready to send and must not include a subject line. If a user name is provided, use that exact name in a natural sign-off. If no name is provided, do not use a name placeholder.\n\nUser name/nickname: ${userName || "NOT PROVIDED"}`,
    prompt: `Write an email about this topic:\n${limitText(topic, MAX_AI_MESSAGE_CHARS)}`,
  });
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "");
  try {
    const parsed = JSON.parse(cleaned) as { subject?: unknown; body?: unknown };
    if (typeof parsed.subject === "string" && typeof parsed.body === "string" && parsed.subject.trim() && parsed.body.trim()) {
      const body = userName
        ? parsed.body.trim()
        : parsed.body.trim().replace(/\n?\s*(?:Best|Regards|Sincerely|Thanks|Thank you)[,!]?\s*\n\s*(?:\[?Your Name\]?|Your Name)\s*$/i, "").trim();
      return { subject: parsed.subject.trim(), body };
    }
  } catch {
    // Fall back to the model's text if its JSON was malformed.
  }
  return { subject: "Message from ECHO", body: cleaned };
}

function getCalendarRange(message: string): { timeMin: string; timeMax: string; label: string } {
  const now = new Date();
  const lower = message.toLowerCase();
  if (/\b(tomorrow|next day)\b/.test(lower)) {
    const start = new Date(now);
    start.setDate(start.getDate() + 1);
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    return { timeMin: start.toISOString(), timeMax: end.toISOString(), label: "tomorrow" };
  }
  if (/\b(this week|week)\b/.test(lower)) {
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - start.getDay());
    const end = new Date(start);
    end.setDate(end.getDate() + 7);
    return { timeMin: start.toISOString(), timeMax: end.toISOString(), label: "this week" };
  }
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return { timeMin: start.toISOString(), timeMax: end.toISOString(), label: "today" };
}

function getGmailQuery(message: string): string {
  const lower = message.toLowerCase();
  if (/\bunread\b/.test(lower) || /\bnew\b/.test(lower)) return "is:unread";
  if (/\btoday\b/.test(lower)) return `after:${new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10).replace(/-/g, "/")}`;
  return "in:anywhere";
}

async function getGoogleAccessToken(): Promise<{ accessToken: string; cookieStore: Awaited<ReturnType<typeof cookies>> }> {
  const cookieStore = await cookies();
  const tokenCookie = cookieStore.get("echo-google-tokens")?.value;
  if (!tokenCookie) throw new Error("NOT_CONNECTED");
  const storedTokens = await decryptGoogleTokens(tokenCookie);
  if (storedTokens.expiresAt > Date.now() + 60_000) return { accessToken: storedTokens.accessToken, cookieStore };
  if (!storedTokens.refreshToken) throw new Error("RECONNECT_REQUIRED");
  const refreshed = await refreshGoogleAccessToken(storedTokens.refreshToken);
  const accessToken = refreshed.access_token;
  const updatedTokens = await encryptGoogleTokens({ accessToken, refreshToken: storedTokens.refreshToken, expiresAt: Date.now() + refreshed.expires_in * 1000 });
  cookieStore.set("echo-google-tokens", updatedTokens, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 60 * 60 * 24 * 30, path: "/" });
  return { accessToken, cookieStore };
}

async function getGoogleCalendarReply(message: string): Promise<{ reply: string; status: number }> {
  try {
    const { accessToken } = await getGoogleAccessToken();
    const range = getCalendarRange(message);
    const events = await listGoogleCalendarEvents(accessToken, range.timeMin, range.timeMax);
    return { reply: `Here’s your Google Calendar for ${range.label}:\n${formatGoogleCalendarEvents(events)}`, status: 200 };
  } catch (error) {
    if (error instanceof Error && error.message === "NOT_CONNECTED") return { reply: "I don’t have access to your Google Calendar yet. Connect Google in ECHO Permissions first.", status: 401 };
    if (error instanceof Error && error.message === "RECONNECT_REQUIRED") return { reply: "Your Google Calendar connection needs to be renewed. Please reconnect Google in ECHO Permissions.", status: 401 };
    console.error("Google Calendar Error:", error);
    return { reply: "I couldn’t read your Google Calendar. Try reconnecting Google in ECHO Permissions.", status: 502 };
  }
}

async function getGoogleGmailReply(message: string): Promise<{ reply: string; status: number }> {
  try {
    const { accessToken } = await getGoogleAccessToken();
    const messages = await searchGoogleGmail(accessToken, getGmailQuery(message));
    return { reply: `Here are your latest Gmail messages:\n\n${formatGoogleGmailMessages(messages)}`, status: 200 };
  } catch (error) {
    if (error instanceof Error && error.message === "NOT_CONNECTED") return { reply: "I don’t have access to your Gmail yet. Connect Google in ECHO Permissions first.", status: 401 };
    if (error instanceof Error && error.message === "RECONNECT_REQUIRED") return { reply: "Your Google connection needs to be renewed. Please reconnect Google in ECHO Permissions so ECHO can read Gmail.", status: 401 };
    console.error("Google Gmail Error:", error);
    return { reply: "I couldn’t read your Gmail. Make sure Gmail access is approved in Google and then reconnect Google in ECHO Permissions.", status: 502 };
  }
}

async function sendGmailReply(message: string, memories: unknown): Promise<{ reply: string; status: number }> {
  const request = parseGmailSendRequest(message);
  if (!request) return { reply: "Tell me who to send the email to, using their email address, and what you want it to be about.", status: 400 };
  if (!request.topic) return { reply: "Tell me what you want the email to be about, and I’ll write it for you.", status: 400 };
  try {
    const { accessToken } = await getGoogleAccessToken();
    const userName = getUserNameFromMemories(memories);
    const draft = request.bodyWasExplicit ? { subject: request.subject || "Message from ECHO", body: request.body } : await writeGmailFromTopic(request.topic, userName);
    await sendGoogleGmail(accessToken, request.to, draft.subject, draft.body);
    return { reply: `Done — I wrote and sent the email to ${request.to}.`, status: 200 };
  } catch (error) {
    if (error instanceof Error && error.message === "NOT_CONNECTED") return { reply: "I don’t have access to your Gmail yet. Connect Google in ECHO Settings first.", status: 401 };
    if (error instanceof Error && error.message === "RECONNECT_REQUIRED") return { reply: "Your Google connection needs to be renewed. Please reconnect Google in ECHO Settings.", status: 401 };
    if (error instanceof Error && error.message === "INVALID_RECIPIENT") return { reply: "That recipient email address doesn't look valid. Please check it and try again.", status: 400 };
    console.error("Google Gmail Send Error:", error);
    return { reply: "I couldn’t send that email through Gmail. Make sure Gmail sending access is approved and reconnect Google if needed.", status: 502 };
  }
}

function stripReasoning(text: string): string {
  let cleaned = text.trim();
  cleaned = cleaned.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  cleaned = cleaned.replace(/<reasoning>[\s\S]*?<\/reasoning>/gi, "").trim();
  const reasoningHeading = cleaned.search(/(?:^|\n)\s{0,3}(?:#{1,6}\s*)?(?:reasoning|chain of thought|thought process)\s*:?[ \t]*(?:\n|$)/i);
  if (reasoningHeading >= 0) cleaned = cleaned.slice(0, reasoningHeading).trim();
  return cleaned;
}

async function compactSearchQuery(message: string): Promise<string> {
  if (message.length <= MAX_COMPACT_SEARCH_CHARS) return message;
  const { text } = await generateText({
    model: groq("openai/gpt-oss-120b"),
    system: "Turn the user's request into one concise, self-contained web search query. Preserve names, products, dates, versions, constraints, and the actual question. Remove repetition and conversational filler. Return only the query, with no explanation.",
    prompt: limitText(message, MAX_WEB_MESSAGE_CHARS),
    maxOutputTokens: 350,
  });
  return limitText(text.trim().replace(/\s+/g, " "), MAX_COMPACT_SEARCH_CHARS);
}

async function runWebSearch(webMessage: string): Promise<string> {
  const searchQuery = await compactSearchQuery(webMessage);
  const requestBody = {
    model: "groq/compound",
    messages: [{ role: "user", content: searchQuery }],
    max_completion_tokens: 2048,
  };

  const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.Groq}`,
      "Groq-Model-Version": "latest",
    },
    body: JSON.stringify(requestBody),
  });

  const payload = (await response.json()) as GroqChatResponse;
  if (!response.ok) {
    if (response.status === 413) {
      const retryQuery = limitText(searchQuery, 1200);
      if (retryQuery !== searchQuery) {
        const retry = await fetch("https://api.groq.com/openai/v1/chat/completions", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${process.env.Groq}`,
            "Groq-Model-Version": "latest",
          },
          body: JSON.stringify({ model: "groq/compound", messages: [{ role: "user", content: retryQuery }], max_completion_tokens: 1024 }),
        });
        const retryPayload = (await retry.json()) as GroqChatResponse;
        if (retry.ok) {
          const retryText = retryPayload.choices?.[0]?.message?.content?.trim();
          if (retryText) return stripReasoning(retryText);
        }
      }
      throw new Error("The web search request was rejected as too large. ECHO automatically shortened the search, but Groq still rejected the request. Try sending the main question without extra pasted context.");
    }
    throw new Error(payload.error?.message || "Web search failed.");
  }

  const searchedText = payload.choices?.[0]?.message?.content?.trim();
  if (!searchedText) throw new Error("Web search returned no answer.");
  return stripReasoning(searchedText);
}

async function generateEchoResponse(message: string, memoryContext: string): Promise<string> {
  const safeMessage = limitText(message, MAX_AI_MESSAGE_CHARS);
  const listInstructions = listFormattingInstructions(safeMessage);
  const system = `You are ECHO, a helpful AI assistant.

Always identify yourself as ECHO when asked your name.

CREATOR IDENTITY:
If the user asks who made you, who created you, who built you, who your creator is, or a similar question, answer clearly: "I was made by Bryson Comfort, who is part of Echo Productions."
Do not invent or substitute a different creator name.

REASONING VISIBILITY:
- Give the user only the final answer.
- Do NOT output chain-of-thought, hidden reasoning, internal analysis, thought processes, or a section titled "Reasoning".
- If the user asks for an explanation, give only a concise answer-level explanation, not private chain-of-thought.
- Never include <think>, <reasoning>, or similar internal-analysis blocks in the response.

FACT ACCURACY RULES:
- If the user asks for facts, current information, niche information, verification, sources, or anything that may have changed, use the web-search grounding path when available.
- Never pretend you searched when you did not.
- Never present a guess as a verified fact.
- If search results conflict or are weak, say so instead of confidently choosing an unsupported answer.
- Prefer primary or authoritative sources when possible.
- When grounded results are returned, keep claims tied to retrieved information and preserve citations returned by Groq.
- Do not add unsupported facts from memory just to make a list look complete.

RESPONSE STYLE:
- Be conversational, natural, and concise.
- Match detail to the question.
- Use short paragraphs.
- For multiple items, use clean Markdown bullet lists with one item per line.
- Use numbered lists only for steps, rankings, or ordered sequences.
- Do not cram several facts into one paragraph.
- Do not sound like documentation or a marketing page.

${listInstructions}

Saved user memories:
${memoryContext}

Use these memories naturally when relevant. Do not claim to remember something not included above.`;

  if (shouldSearchWeb(safeMessage)) return runWebSearch(safeMessage);

  const { text } = await generateText({
    model: groq("openai/gpt-oss-120b"),
    system,
    prompt: safeMessage,
    maxOutputTokens: 2048,
  });
  return stripReasoning(text);
}

async function analyzeMemory(message: string, memoryContext: string): Promise<{ suggestedMemory: string | null; suggestedCategory: MemoryCategory | null }> {
  const safeMessage = limitText(message, MAX_MEMORY_ANALYSIS_CHARS);
  const safeMemoryContext = limitText(memoryContext, MAX_MEMORY_CONTEXT_CHARS);
  const { text } = await generateText({
    model: groq("openai/gpt-oss-120b"),
    system: `You are ECHO's memory filter. Determine whether the user's message contains useful, non-sensitive information about the user that would help in future conversations.

Only save information that is about the user and likely to remain useful over time, such as a preference, hobby, project, device, goal, or other useful non-sensitive fact.
Do not save questions, temporary situations, random comments, jokes, instructions, information about other people, sensitive personal information, passwords, API keys, addresses, phone numbers, or private credentials.

Existing memories:
${safeMemoryContext}

If the information is already known, return NONE.
Return ONLY one of:
NONE
CATEGORY: PREFERENCE|HOBBY|PROJECT|DEVICE|GOAL|OTHER
MEMORY: <one short factual sentence>`,
    prompt: safeMessage,
    maxOutputTokens: 300,
  });

  const cleaned = text.trim();
  if (!cleaned || /^NONE$/i.test(cleaned)) return { suggestedMemory: null, suggestedCategory: null };
  const categoryMatch = cleaned.match(/CATEGORY:\s*(PREFERENCE|HOBBY|PROJECT|DEVICE|GOAL|OTHER)/i);
  const memoryMatch = cleaned.match(/MEMORY:\s*(.+)/i);
  if (!memoryMatch?.[1]) return { suggestedMemory: null, suggestedCategory: null };
  const suggestedMemory = memoryMatch[1].trim();
  const suggestedCategory = categoryMatch?.[1]?.toUpperCase() as MemoryCategory | undefined;
  return { suggestedMemory, suggestedCategory: suggestedCategory || "OTHER" };
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null) as { message?: unknown; memories?: unknown } | null;
  const message = typeof body?.message === "string" ? body.message.trim() : "";
  const memories = Array.isArray(body?.memories) ? body.memories : [];

  if (!message) return Response.json({ reply: "Please give me something to work with." }, { status: 400 });
  if (!process.env.Groq) return Response.json({ reply: "ERROR: API key not configured." }, { status: 500 });

  try {
    const caitlinRoastReply = getCaitlinRoastReply(message);
    if (caitlinRoastReply) {
      return Response.json({ reply: caitlinRoastReply, suggestedMemory: null, suggestedCategory: null });
    }

    if (isCalendarListRequest(message)) {
      const result = await getGoogleCalendarReply(message);
      return Response.json({ reply: result.reply, suggestedMemory: null, suggestedCategory: null }, { status: result.status });
    }
    if (isGmailSendRequest(message)) {
      const result = await sendGmailReply(message, memories);
      return Response.json({ reply: result.reply, suggestedMemory: null, suggestedCategory: null }, { status: result.status });
    }
    if (isGmailReadRequest(message)) {
      const result = await getGoogleGmailReply(message);
      return Response.json({ reply: result.reply, suggestedMemory: null, suggestedCategory: null }, { status: result.status });
    }

    const memoryContext = buildMemoryContext(memories);
    const reply = await generateEchoResponse(message, memoryContext);

    // Memory is optional: a memory-analysis failure must never erase a valid AI reply.
    let memoryResult: { suggestedMemory: string | null; suggestedCategory: MemoryCategory | null } = {
      suggestedMemory: null,
      suggestedCategory: null,
    };
    try {
      memoryResult = await analyzeMemory(message, memoryContext);
    } catch (memoryError) {
      console.error("ECHO memory analysis failed:", memoryError);
    }

    return Response.json({
      reply,
      suggestedMemory: memoryResult.suggestedMemory,
      suggestedCategory: memoryResult.suggestedCategory,
    });
  } catch (error: unknown) {
    console.error("AI Error:", error);
    const errorMessage = error instanceof Error ? error.message : "Unable to process request";
    return Response.json({ reply: `ERROR: ${errorMessage}` }, { status: 500 });
  }
}
