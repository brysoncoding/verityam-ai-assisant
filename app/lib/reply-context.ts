type Turn = { id: string; role: "user" | "assistant"; content: string };

export const maxTaskNoteLength = 1200;

export function replyContext(messages: Turn[], excluded: readonly string[], recalled: readonly string[]) {
  const exclusions = new Set(excluded.map((id) => id.toLowerCase()));
  const recalls = new Set(recalled.map((id) => id.toLowerCase()));
  const latest = messages.length - 1;
  const picked = new Map<number, Turn>();
  let remaining = 48_000;
  for (const selection of ["current", "recalled", "recent"] as const) {
    for (let index = latest; index >= 0 && remaining > 0 && picked.size < 24; index--) {
      const message = messages[index];
      const id = message.id.toLowerCase();
      if (selection === "current" ? index !== latest : picked.has(index) || exclusions.has(id)
        || (selection === "recalled" && !recalls.has(id))) continue;
      if (message.content.length > remaining && selection !== "current") {
        if (selection === "recent") break;
        continue;
      }
      const content = message.content.slice(0, remaining).toWellFormed();
      picked.set(index, { ...message, content });
      remaining -= content.length;
    }
  }
  return [...picked.entries()].sort(([left], [right]) => left - right).map(([, turn]) => turn);
}
