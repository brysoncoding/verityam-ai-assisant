import { createServer } from "node:http";
import { setTimeout as delay } from "node:timers/promises";

createServer(async (request, response) => {
  try {
    const openai = request.url === "/v1/chat/completions";
    if ((!openai && request.url !== "/openai/v1/chat/completions") || request.method !== "POST") throw new Error("Unexpected route");
    let raw = "";
    for await (const chunk of request) raw += chunk;
    const input = JSON.parse(raw);
    const message = input.messages.at(-1).content;
    const system = input.messages.find(({ role }) => role === "system")?.content ?? "";
    const models = openai ? ["gpt-4.1-mini"] : ["openai/gpt-oss-20b", "openai/gpt-oss-120b"];
    const expectedHistory = ["History turn 0", ...Array.from({ length: 22 }, (_, index) => `History turn ${index + 4}`)];
    if (input.tools?.length || !models.includes(input.model)) throw new Error("Unexpected model request");
    if (!input.stream) {
      if (!system.startsWith("Summarize the supplied chat")) throw new Error("Unexpected summary instructions");
      const turns = JSON.parse(message).map(({ content }) => content);
      const exact = JSON.stringify(turns) === JSON.stringify([...expectedHistory, "fixture context review"])
        || JSON.stringify(turns) === JSON.stringify(["Keep the north station.", "fixture summary note"]);
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(JSON.stringify({ id: "echo-fixture-summary", object: "chat.completion", created: 1, model: input.model,
        choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant",
          content: exact && !system.includes("Group readings by station.") ? "Fixture summary of reviewed turns." : "Wrong summary input." } }],
      }));
      return;
    }
    if (!openai && message.includes("fixture error")) {
      response.writeHead(503, { "Content-Type": "application/json" });
      response.end(JSON.stringify({ error: { message: "Fixture unavailable" } }));
      return;
    }
    response.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store" });
    const send = (delta, reason = null) => response.write(`data: ${JSON.stringify({ id: "echo-fixture-reply", object: "chat.completion.chunk",
      created: 1, model: input.model, choices: [{ index: 0, delta, finish_reason: reason }] })}\n\n`);
    send({ role: "assistant", content: "Fixture reply: " });
    await delay(message.includes("pause fixture") ? 5500 : openai && message.includes("fixture error") ? 1800 : 350);
    if (response.destroyed) return;
    if (!openai && message.includes("fixture partial")) {
      send({}, "content_filter");
      response.end("data: [DONE]\n\n");
      return;
    }
    send({ content: message.includes("fixture context review")
      ? (JSON.stringify(input.messages.filter(({ role }) => role !== "system").slice(0, -1).map(({ content }) => content)) === JSON.stringify(expectedHistory)
        && system.includes("Only report tidal range") ? "correct reviewed context." : "wrong reviewed context.")
      : message.includes("fixture memory")
      ? (system.includes("Report measurements in knots") && system.includes("Group readings by station.")
        && !system.includes("Root transcript only") && !system.includes("Bob’s private note") ? "correct scoped memory." : "wrong scoped memory.")
      : message.includes("fixture source check")
      ? (system.includes("Salinity: 31‰") && !system.includes("western basin") ? "correct source excerpt." : "wrong source excerpt.")
      : message.includes("fixture summary note")
      ? (system.includes("Fixture summary of reviewed turns.") ? "accepted summary note." : "no summary note.")
      : message.includes("fixture style")
      ? (system.includes("Avoid jokes. Sound enthusiastic. Use professional language. Keep answers concise.")
        && !system.includes("Group readings by station.") ? "correct reply style." : "wrong reply style.")
      : (system.includes("Group readings by station.") ? "project instructions applied." : "no project instructions.") });
    send({}, "stop");
    response.end("data: [DONE]\n\n");
  } catch {
    if (!response.headersSent) response.writeHead(400);
    response.end();
  }
}).listen(Number(process.env.PORT ?? 53004), "127.0.0.1");
