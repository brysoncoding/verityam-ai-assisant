"use client";

import { useEffect, useState } from "react";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

type StoredChatMessage = {
  id?: number;
  role?: "user" | "assistant";
  content?: string;
};

const CHAT_HISTORY_KEY = "echo-chat-history-v1";
const CHAT_CONTEXT_LIMIT = 12;

function buildConversationContext(messages: StoredChatMessage[]): string {
  return messages
    .filter((message) => (message.role === "user" || message.role === "assistant") && typeof message.content === "string" && message.content.trim())
    .slice(-CHAT_CONTEXT_LIMIT)
    .map((message) => `${message.role === "user" ? "User" : "ECHO"}: ${message.content!.trim()}`)
    .join("\n");
}

function isCalendarCreateRequest(message: string): boolean {
  const lower = message.toLowerCase();
  const calendarWord = /\b(calendar|schedule|appointment|event)\b/.test(lower);
  const createWord = /\b(add|create|schedule|book|put|set|make)\b/.test(lower);
  const timeOrDate = /\b(today|tomorrow|tonight|monday|tuesday|wednesday|thursday|friday|saturday|sunday|\d{1,2}(?::\d{2})?\s*(?:am|pm)|\d{1,2}\/\d{1,2})\b/i.test(lower);
  return calendarWord && createWord && timeOrDate;
}

function cleanTextForSpeech(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*\d+[.)]\s+/gm, "")
    .replace(/[*_~]+/g, "")
    .replace(/\|/g, " ")
    .replace(/>{1,}\s?/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export default function PWAInstallPrompt() {
  const [installEvent, setInstallEvent] = useState<InstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [showInstructions, setShowInstructions] = useState(false);

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches ||
      Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone);
    setInstalled(standalone);

    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallEvent(event as InstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setInstalled(true);
      setInstallEvent(null);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  useEffect(() => {
    const showInstallHelp = () => setShowInstructions(true);
    window.addEventListener("echo:show-install-help", showInstallHelp);
    return () => window.removeEventListener("echo:show-install-help", showInstallHelp);
  }, []);

  useEffect(() => {
    const originalFetch = window.fetch.bind(window);

    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;

      if (!url.includes("/api/chat") || !init?.body || typeof init.body !== "string") {
        return originalFetch(input, init);
      }

      try {
        const payload = JSON.parse(init.body) as { message?: unknown; memories?: unknown };
        if (typeof payload.message !== "string" || !payload.message.trim()) {
          return originalFetch(input, init);
        }

        if (isCalendarCreateRequest(payload.message)) {
          const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
          return originalFetch("/api/calendar/create", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ message: payload.message, timeZone }),
          });
        }

        const rawHistory = window.localStorage.getItem(CHAT_HISTORY_KEY);
        if (!rawHistory) return originalFetch(input, init);

        const parsed: unknown = JSON.parse(rawHistory);
        if (!Array.isArray(parsed)) return originalFetch(input, init);

        const context = buildConversationContext(parsed as StoredChatMessage[]);
        if (!context) return originalFetch(input, init);

        const existingMemories = Array.isArray(payload.memories) ? payload.memories : [];
        const contextMemory = {
          category: "OTHER",
          text: `Recent conversation context for the current chat. Use this only to understand references and follow-ups; do not treat it as a saved user memory.\n${context}`,
        };

        const nextPayload = {
          ...payload,
          memories: [...existingMemories, contextMemory],
        };

        return originalFetch(input, {
          ...init,
          body: JSON.stringify(nextPayload),
        });
      } catch {
        return originalFetch(input, init);
      }
    };

    return () => {
      window.fetch = originalFetch;
    };
  }, []);

  useEffect(() => {
    if (!("speechSynthesis" in window)) return;

    const speechSynthesis = window.speechSynthesis;
    const originalSpeak = speechSynthesis.speak.bind(speechSynthesis);

    speechSynthesis.speak = (utterance: SpeechSynthesisUtterance) => {
      const cleaned = cleanTextForSpeech(utterance.text);
      if (!cleaned) return;
      utterance.text = cleaned;
      originalSpeak(utterance);
    };

    return () => {
      speechSynthesis.speak = originalSpeak;
    };
  }, []);

  if (installed) return null;

  async function install() {
    if (installEvent) {
      await installEvent.prompt();
      const choice = await installEvent.userChoice;
      if (choice.outcome === "accepted") setInstalled(true);
      setInstallEvent(null);
      return;
    }
    setShowInstructions(true);
  }

  const isIOS = typeof navigator !== "undefined" &&
    (/iphone|ipad|ipod/i.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));

  return (
    <>
      <button type="button" className="pwaInstallFloating" onClick={install} aria-label="Add ECHO to Home Screen">
        <span className="installGlyph">＋</span>
        <span>ADD TO HOME SCREEN</span>
      </button>
      {showInstructions && (
        <div className="installOverlay" role="presentation" onClick={() => setShowInstructions(false)}>
          <section className="installDialog" role="dialog" aria-modal="true" aria-labelledby="installTitle" onClick={(event) => event.stopPropagation()}>
            <button type="button" className="installClose" onClick={() => setShowInstructions(false)} aria-label="Close">×</button>
            <div className="installDialogIcon">E</div>
            <h2 id="installTitle">ADD ECHO TO YOUR HOME SCREEN</h2>
            {isIOS ? (
              <ol>
                <li>Open this page in <strong>Safari</strong>.</li>
                <li>Tap the <strong>Share</strong> button (the square with the arrow).</li>
                <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
                <li>Tap <strong>Add</strong> in the top-right corner.</li>
              </ol>
            ) : (
              <ol>
                <li>Open your browser menu (usually <strong>⋮</strong> or <strong>Share</strong>).</li>
                <li>Choose <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li>
                <li>Confirm the install prompt.</li>
              </ol>
            )}
            {isIOS && <p className="installNote">If you don't see that option, make sure this page is open in Safari rather than inside another app.</p>}
            <button type="button" className="installDone" onClick={() => setShowInstructions(false)}>GOT IT</button>
          </section>
        </div>
      )}
      <style jsx>{`
        .pwaInstallFloating{position:fixed;right:16px;bottom:calc(18px + env(safe-area-inset-bottom));z-index:9000;display:flex;align-items:center;gap:8px;padding:12px 15px;border:1px solid rgba(98,207,255,.38);border-radius:999px;background:linear-gradient(135deg,rgba(13,42,59,.98),rgba(4,12,19,.98));color:#e9fbff;box-shadow:0 8px 28px rgba(0,0,0,.38),0 0 22px rgba(45,171,255,.14);font:inherit;font-size:10px;font-weight:900;letter-spacing:.1em;cursor:pointer}
        .pwaInstallFloating:hover{border-color:rgba(130,225,255,.75);transform:translateY(-1px)}
        .installGlyph{font-size:17px;line-height:10px;color:#7edcff}
        .installOverlay{position:fixed;inset:0;z-index:10000;display:grid;place-items:center;padding:20px;background:rgba(0,4,8,.76);backdrop-filter:blur(8px)}
        .installDialog{position:relative;width:min(100%,390px);padding:26px 23px 22px;border:1px solid rgba(98,207,255,.28);border-radius:22px;background:linear-gradient(145deg,#0b1720,#05090e 70%);box-shadow:0 24px 80px rgba(0,0,0,.55);color:#e9fbff}
        .installClose{position:absolute;top:12px;right:14px;border:0;background:transparent;color:#9ab4c0;font-size:25px;cursor:pointer}
        .installDialogIcon{width:48px;height:48px;display:grid;place-items:center;margin-bottom:17px;border:1px solid rgba(98,207,255,.35);border-radius:14px;background:rgba(45,171,255,.1);color:#dff9ff;font-size:24px;font-weight:900;box-shadow:0 0 24px rgba(45,171,255,.13)}
        .installDialog h2{margin:0 28px 18px 0;font-size:15px;line-height:1.4;letter-spacing:.09em}
        .installDialog ol{margin:0;padding-left:21px;color:rgba(220,240,248,.8);font-size:13px;line-height:1.65}
        .installDialog li{padding-left:4px;margin:0 0 8px}
        .installDialog strong{color:#8cddff}
        .installNote{margin:14px 0 0;color:rgba(190,220,232,.58);font-size:11px;line-height:1.5}
        .installDone{width:100%;margin-top:20px;padding:12px;border:1px solid rgba(98,207,255,.35);border-radius:11px;background:rgba(20,80,110,.38);color:#e9fbff;font:inherit;font-size:10px;font-weight:900;letter-spacing:.14em;cursor:pointer}
        @media(max-width:600px){.pwaInstallFloating{right:10px;bottom:calc(12px + env(safe-area-inset-bottom));padding:11px 13px;font-size:9px}}
      `}</style>
    </>
  );
}
