import { createGroq } from "@ai-sdk/groq";
import { createOpenAI } from "@ai-sdk/openai";
import type { LanguageModel } from "ai";

const groqKey = process.env.ECHO_ACCOUNT_GROQ_API_KEY;
const openAIKey = process.env.ECHO_ACCOUNT_OPENAI_API_KEY;
const groq = groqKey ? createGroq({ apiKey: groqKey, baseURL: process.env.ECHO_ACCOUNT_GROQ_BASE_URL }) : null;
const openai = openAIKey ? createOpenAI({ apiKey: openAIKey, baseURL: process.env.ECHO_ACCOUNT_OPENAI_BASE_URL }) : null;

const registry: Record<"groq-fast" | "groq-reasoning" | "openai-mini", {
  provider: "Groq" | "OpenAI"; model: string; connect?: ((model: string) => LanguageModel) | null;
}> = {
  "groq-fast": { provider: "Groq", model: "openai/gpt-oss-20b", connect: groq },
  "groq-reasoning": { provider: "Groq", model: "openai/gpt-oss-120b", connect: groq },
  "openai-mini": { provider: "OpenAI", model: "gpt-4.1-mini", connect: openai?.chat },
};

type Model = keyof typeof registry;

// Auto tries a task-appropriate model first and at most one alternate provider.
const choices: Record<string, { label: string; order: Model[] }> = {
  everyday: { label: "Auto · Everyday", order: ["groq-fast", "openai-mini"] },
  coding: { label: "Auto · Coding", order: ["openai-mini", "groq-reasoning"] },
  reasoning: { label: "Auto · Reasoning", order: ["groq-reasoning", "openai-mini"] },
  "groq-fast": { label: "Groq · GPT-OSS 20B", order: ["groq-fast"] },
  "groq-reasoning": { label: "Groq · GPT-OSS 120B", order: ["groq-reasoning"] },
  "openai-mini": { label: "OpenAI · GPT-4.1 mini", order: ["openai-mini"] },
};

export function accountModelRoute(choice: string) {
  if (!Object.hasOwn(choices, choice)) return null;
  return choices[choice].order.flatMap((id) => {
    const { provider, model, connect } = registry[id];
    return connect ? [{ provider, model, connect }] : [];
  });
}

export function accountModelOptions() {
  return Object.entries(choices).flatMap(([id, { label }]) => {
    const route = accountModelRoute(id)!;
    return route.length ? [{ id, label, providers: route.map(({ provider }) => provider) }] : [];
  });
}
