"use client";

import { useEffect, useState } from "react";

type Send = { owner: string; conversationId: string; revision: number | null; title: string; id: string; content: string };

async function outbox<T>(mode: IDBTransactionMode, operation: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const database = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open("echo-conversation-outbox", 1);
    open.onupgradeneeded = () => {
      open.result.createObjectStore("messages", { keyPath: ["owner", "conversationId"] }).createIndex("owner", "owner");
    };
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction("messages", mode);
      const request = operation(transaction.objectStore("messages"));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(request.error ?? transaction.error);
    });
  } finally {
    database.close();
  }
}

export function useConversationOutbox(accountId: string, onSynced: (id: string) => void) {
  const [pending, setPending] = useState<Send[]>([]);
  const [problems, setProblems] = useState<Record<string, { text: string; canCopyToNew: boolean }>>({});
  const [online, setOnline] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("echo-conversation-outbox") : null;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let busy = false;
    let runAgain = false;

    async function sync() {
      if (signal.aborted) return;
      setOnline(navigator.onLine);
      if (busy) { runAgain = true; return; }
      busy = true;
      clearTimeout(retryTimer);
      try {
        const sends = await outbox<Send[]>("readonly", (store) => store.index("owner").getAll(accountId));
        if (signal.aborted) return;
        setPending(sends);
        const failures: typeof problems = {};
        for (const send of sends) {
          if (signal.aborted || !navigator.onLine) break;
          const message = { id: send.id, role: "user", content: send.content };
          let response: Response;
          try {
            response = await fetch(send.revision === null ? "/api/conversations" : `/api/conversations/${send.conversationId}`, {
              method: send.revision === null ? "POST" : "PATCH", signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]),
              headers: { "X-Echo-Account": accountId, "Content-Type": "application/json" },
              body: JSON.stringify(send.revision === null ? { id: send.conversationId, messages: [message] }
                : { revision: send.revision, writeId: send.id, append: [message] }),
            });
          } catch {
            if (!signal.aborted) retryTimer = setTimeout(sync, 15_000);
            break;
          }
          if (!response.ok) {
            if (response.status === 409) failures[send.id] = { text: "This chat changed before your message synced. Copy your message or save it as a new chat.", canCopyToNew: true };
            else if (response.status === 401) { failures[send.id] = { text: "Sign back in to this Echo account to sync.", canCopyToNew: false }; break; }
            else if (response.status >= 500 || response.status === 429) {
              retryTimer = setTimeout(sync, 15_000);
              break;
            } else failures[send.id] = { text: "Echo couldn’t save this message to its original chat.", canCopyToNew: send.revision !== null };
            continue;
          }
          await outbox("readwrite", (store) => {
            const key = [accountId, send.conversationId];
            const get = store.get(key);
            get.onsuccess = () => { if (get.result?.id === send.id) store.delete(key); };
            return get;
          });
          if (signal.aborted) return;
          setPending((previous) => previous.filter(({ id }) => id !== send.id));
          channel?.postMessage({ owner: accountId, changed: send.conversationId });
          onSynced(send.conversationId);
        }
        if (!signal.aborted) setProblems(failures);
      } catch {
        if (!signal.aborted) setError("Echo couldn’t open this browser’s pending messages.");
      } finally {
        busy = false;
        if (runAgain && !signal.aborted) { runAgain = false; void sync(); }
      }
    }

    if (channel) channel.onmessage = ({ data }) => {
      if (data?.owner !== accountId) return;
      if (typeof data.changed === "string") onSynced(data.changed);
      void sync();
    };
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    void sync();
    return () => {
      controller.abort();
      channel?.close();
      clearTimeout(retryTimer);
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, [accountId, onSynced, retry]);

  async function queue(content: string, conversation?: { id: string; revision: number; title: string }, replace?: Send) {
    const send = { owner: accountId, id: crypto.randomUUID(), conversationId: conversation?.id ?? crypto.randomUUID(),
      revision: conversation?.revision ?? null, title: conversation?.title ?? "New chat", content };
    await outbox("readwrite", (store) => {
      const added = store.add(send);
      if (replace) {
        const key = [accountId, replace.conversationId];
        const old = store.get(key);
        old.onsuccess = () => { if (old.result?.id === replace.id) store.delete(key); };
      }
      return added;
    });
    setPending((previous) => [...previous.filter(({ id }) => id !== replace?.id), send]);
    setError("");
    setRetry((value) => value + 1);
    return send.conversationId;
  }

  return { pending, problems, online, error, queue, retry: () => { setError(""); setRetry((value) => value + 1); } };
}
