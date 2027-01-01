"use client";

import { useEffect, useState } from "react";
import styles from "../account/account.module.css";
import library from "./library.module.css";

type Lookup = { id: string; matches: number; createdAt: string; projectName: string };

export default function ProjectLookupActivity({ conversationId, online, refresh, request }: {
  conversationId: string; online: boolean; refresh: number;
  request: <T>(path: string, init?: RequestInit) => Promise<T>;
}) {
  const [open, setOpen] = useState(false);
  const [entries, setEntries] = useState<Lookup[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!open || !online) return;
    const controller = new AbortController();
    request<{ lookups: Lookup[] }>(`/${conversationId}/activity`, { signal: controller.signal })
      .then(({ lookups }) => { if (!controller.signal.aborted) { setEntries(lookups); setError(""); } })
      .catch((failure: Error) => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [conversationId, online, open, refresh, request]);

  return <div className={styles.section}>
    <div><button type="button" className={styles.secondary} aria-expanded={open} onClick={() => setOpen((value) => !value)}>
      {open ? "Hide tool activity" : "Show tool activity"}
    </button></div>
    {open && <>
      {!online ? <p role="status">Reconnect to see recent tool activity.</p> : error ? <p role="alert">{error}</p>
        : !entries ? <p role="status">Loading tool activity…</p> : !entries.length ? <p>No project file searches for this chat yet.</p>
        : <ul className={library.messages} aria-label="Recent project file searches">{entries.map(({ id, matches, projectName, createdAt }) => <li key={id}>
          <p>Searched files in {projectName}. Found {matches} {matches === 1 ? "match" : "matches"}.</p>
          <time className={styles.eyebrow} dateTime={createdAt}>{new Date(createdAt).toLocaleString()}</time>
        </li>)}</ul>}
    </>}
  </div>;
}
