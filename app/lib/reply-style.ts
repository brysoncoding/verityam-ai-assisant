import { z } from "zod";

const level = z.enum(["less", "balanced", "more"]);
export const replyStyle = z.strictObject({ humor: level, energy: level, formality: level, detail: level });
export type ReplyStyle = z.infer<typeof replyStyle>;

export const defaultReplyStyle: ReplyStyle = {
  humor: "balanced", energy: "balanced", formality: "balanced", detail: "balanced",
};

export const styleDirections = {
  humor: { less: "Avoid jokes.", balanced: "Use occasional wit when appropriate.", more: "Be playful when appropriate." },
  energy: { less: "Keep the tone calm.", balanced: "Match the user’s energy.", more: "Sound enthusiastic." },
  formality: { less: "Use casual language.", balanced: "Sound natural and direct.", more: "Use professional language." },
  detail: { less: "Keep answers concise.", balanced: "Use enough detail to answer well.", more: "Explain the relevant details and give examples." },
} satisfies Record<keyof ReplyStyle, Record<z.infer<typeof level>, string>>;
