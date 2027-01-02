"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import styles from "../account/account.module.css";
import library from "./library.module.css";

type Lookup = { id: string; matches: number; createdAt: string; projectName: string };
type Search = { id: string; outcome: "started" | "completed" | "failed"; matches: number | null; createdAt: string };
type Activity = { lookups: Lookup[]; searches: Search[] };
type Article = { title: string; description: string; url: string };

export default function ChatTools({ conversationId, active, online, refresh, request }: {
  conversationId: string; active: boolean; online: boolean; refresh: number;
  request: <T>(path: string, init?: RequestInit, resource?: string) => Promise<T>;
}) {
  const [open, setOpen] = useState(false);
  const [entries, setEntries] = useState<Activity | null>(null);
  const [error, setError] = useState("");
  const [search, setSearch] = useState<{ results?: Article[]; error?: string; pending?: boolean }>({});
  const [searchCount, setSearchCount] = useState(0);
  const inFlight = useRef<AbortController | null>(null);
  useEffect(() => () => inFlight.current?.abort(), []);
  useEffect(() => {
    if (!open || !online) return;
    const controller = new AbortController();
    request<Activity>(`/${conversationId}/activity`, { signal: controller.signal })
      .then((activity) => { if (!controller.signal.aborted) { setEntries(activity); setError(""); } })
      .catch((failure: Error) => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [conversationId, online, open, refresh, request, searchCount]);

  async function searchWikipedia(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!active || !online || inFlight.current) return;
    const query = String(new FormData(event.currentTarget).get("query") ?? "").trim().toWellFormed();
    if (query.length < 2) { setSearch({ error: "Enter at least two characters." }); return; }
    const controller = new AbortController();
    inFlight.current = controller;
    setSearch({ pending: true });
    try {
      const { results } = await request<{ results: Article[] }>(`/${conversationId}`, {
        method: "POST", signal: controller.signal, body: JSON.stringify({ query }),
      }, "conversation-research");
      if (!controller.signal.aborted) setSearch({ results });
    } catch (failure) {
      if (!controller.signal.aborted) setSearch({ error: failure instanceof Error && typeof failure.cause === "number"
        ? failure.message : "Echo couldn’t reach Wikipedia search. Try again." });
    } finally {
      inFlight.current = null;
      if (!controller.signal.aborted) setSearchCount((count) => count + 1);
    }
  }

  return <div className={styles.section}>
    {active && <details className={library.research}>
      <summary>Wikipedia research</summary>
      <form className={styles.form} onSubmit={searchWikipedia}>
        <p>Only your search terms go to English Wikipedia. Echo leaves your chat and model context unchanged.</p>
        <label>Wikipedia search terms<input name="query" type="search" required minLength={2} maxLength={160} disabled={!online || search.pending} /></label>
        <div><button type="submit" className={styles.secondary} disabled={!online || search.pending}>Search Wikipedia</button></div>
      </form>
      {!online ? <p role="status">Reconnect to search Wikipedia.</p> : search.pending ? <p role="status">Searching Wikipedia…</p> : null}
      {search.error && <p className={styles.error} role="alert">{search.error}</p>}
      {search.results && (search.results.length ? <ul className={library.messages} aria-label="Wikipedia results">
        {search.results.map(({ title, description, url }) => <li key={url}>
          <a className={styles.textLink} href={url} target="_blank" rel="noopener noreferrer">{title}</a>
          {description && <p>{description}</p>}
        </li>)}
      </ul> : <p role="status">No Wikipedia articles match those terms.</p>)}
    </details>}
    <div><button type="button" className={styles.secondary} aria-expanded={open} onClick={() => setOpen((value) => !value)}>
      {open ? "Hide tool activity" : "Show tool activity"}
    </button></div>
    {open && <>
      {!online ? <p role="status">Reconnect to see recent tool activity.</p> : error ? <p role="alert">{error}</p>
        : !entries ? <p role="status">Loading tool activity…</p> : <>
          {!entries.lookups.length ? <p>No project file searches for this chat yet.</p>
            : <ul className={library.messages} aria-label="Recent project file searches">{entries.lookups.map(({ id, matches, projectName, createdAt }) => <li key={id}>
              <p>Searched files in {projectName}. Found {matches} {matches === 1 ? "match" : "matches"}.</p>
              <time className={styles.eyebrow} dateTime={createdAt}>{new Date(createdAt).toLocaleString()}</time>
            </li>)}</ul>}
          {!!entries.searches.length && <ul className={library.messages} aria-label="Recent Wikipedia searches">
            {entries.searches.map(({ id, outcome, matches, createdAt }) => <li key={id}>
              <p>{outcome === "completed" ? `Searched Wikipedia. Found ${matches} ${matches === 1 ? "article" : "articles"}.`
                : outcome === "failed" ? "Wikipedia search failed." : "Wikipedia search started."}</p>
              <time className={styles.eyebrow} dateTime={createdAt}>{new Date(createdAt).toLocaleString()}</time>
            </li>)}
          </ul>}
        </>}
    </>}
  </div>;
}
