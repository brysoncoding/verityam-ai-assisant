export type ChatMessage = { id: number; role: "user" | "assistant"; content: string };
export type ChatSession = { id: string; title: string; messages: ChatMessage[]; updatedAt: string };

export const CHAT_HISTORY_KEY = "echo-chat-history-v1";
export const LAST_CHAT_KEY = "echo-last-chat-v1";
export const CHAT_SESSIONS_KEY = "echo-chat-sessions-v1";

function isChatMessage(value: unknown): value is ChatMessage {
  if (!value || typeof value !== "object") return false;
  const message = value as Partial<ChatMessage>;
  return typeof message.id === "number" && (message.role === "user" || message.role === "assistant")
    && typeof message.content === "string";
}

function isChatSession(value: unknown): value is ChatSession {
  if (!value || typeof value !== "object") return false;
  const session = value as Partial<ChatSession>;
  return typeof session.id === "string" && typeof session.title === "string" && typeof session.updatedAt === "string"
    && Array.isArray(session.messages) && session.messages.length > 0 && session.messages.every(isChatMessage);
}

export function createSession(messages: ChatMessage[], id = crypto.randomUUID()): ChatSession {
  const firstUserMessage = messages.find((message) => message.role === "user");
  const title = firstUserMessage?.content.replace(/\s+/g, " ").trim() || "New ECHO Chat";
  return { id, title: title.length > 42 ? `${title.slice(0, 42)}…` : title, messages, updatedAt: new Date().toISOString() };
}

export function readLocalChats(storage: Storage) {
  function read(key: string): unknown {
    const value = storage.getItem(key);
    try { return value === null ? null : JSON.parse(value); } catch { return null; }
  }
  const stored = read(CHAT_SESSIONS_KEY);
  const chats = Array.isArray(stored) ? stored.filter(isChatSession) : [];
  const localHistoryKeys = [CHAT_HISTORY_KEY, LAST_CHAT_KEY];
  let migrated = false;

  for (const key of localHistoryKeys) {
    const legacy = read(key);
    if (!Array.isArray(legacy) || !legacy.every(isChatMessage) || !legacy.some(({ role }) => role === "user")) continue;
    if (chats.some(({ messages }) => JSON.stringify(messages) === JSON.stringify(legacy))) continue;
    chats.push(createSession(legacy));
    migrated = true;
  }
  chats.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));

  // Assign stable IDs before dropping legacy copies so a retry can use the same conversation ID.
  if (migrated) storage.setItem(CHAT_SESSIONS_KEY, JSON.stringify(chats));
  for (const key of localHistoryKeys) storage.removeItem(key);
  return chats;
}
