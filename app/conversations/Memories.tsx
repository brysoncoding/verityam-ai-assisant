"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import styles from "../account/account.module.css";
import library from "./library.module.css";

export type MemoryRef = { id: string; revision: number };
type Memory = MemoryRef & { content: string; conversationId: string | null; projectId: string | null; privateOnly: boolean };
type Page = { memories: Memory[]; projectId: string | null; nextOffset: number | null; suggest: boolean };

export default function Memories({ conversationId, latestUserMessage, online, disabled, canSelect, selected, onSelect, request }: {
  latestUserMessage?: { id: string; content: string };
  conversationId: string; online: boolean; disabled: boolean; canSelect: boolean;
  selected: MemoryRef[]; onSelect: (memories: MemoryRef[]) => void;
  request: <T>(path: string, init?: RequestInit, resource?: string) => Promise<T>;
}) {
  const [expanded, setExpanded] = useState(false);
  const [page, setPage] = useState<Page | null>(null);
  const [offset, setOffset] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [editing, setEditing] = useState<string | null>(null);
  const [forgetting, setForgetting] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [dismissed, setDismissed] = useState<string>();
  const draft = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!expanded || !online) return;
    const controller = new AbortController();
    request<Page>(`?conversationId=${conversationId}&offset=${offset}`, { signal: controller.signal }, "memories")
      .then((result) => { if (!controller.signal.aborted) setPage(result); })
      .catch((failure: Error) => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [conversationId, expanded, offset, online, refresh, request]);

  async function save(event: FormEvent<HTMLFormElement>, memory?: Memory) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const content = String(fields.get("content") ?? "").trim().toWellFormed();
    if (!content || saving || disabled || !online) return;
    const kind = fields.get("scope");
    const scope = kind === "project" && page?.projectId ? { kind, id: page.projectId }
      : kind === "conversation" ? { kind, id: conversationId } : { kind: "personal" };
    const privateOnly = fields.has("privateOnly");
    const saved = await write(memory, memory ? "PATCH" : "POST", memory ? { content, revision: memory.revision, privateOnly }
      : { id: crypto.randomUUID(), content, scope, privateOnly });
    if (saved && !memory && form.isConnected) form.reset();
  }

  async function write(memory: Memory | undefined, method: string, body: object) {
    setSaving(true);
    setError("");
    try {
      await request(memory ? `/${memory.id}` : "", { method, body: JSON.stringify(body) }, "memories");
      if (memory) onSelect(selected.filter(({ id }) => id !== memory.id));
      setEditing(null);
      setForgetting(null);
      setOffset(0);
      setRefresh((value) => value + 1);
      return true;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Echo couldn’t save that memory.");
      return false;
    } finally {
      setSaving(false);
    }
  }

  const unavailable = disabled || saving || !online;
  const match = online && page?.suggest && latestUserMessage && dismissed !== latestUserMessage.id
    ? /^I prefer (brief replies|detailed replies|bullet points|metric units|imperial units|24-hour time|12-hour time)\.?$/i.exec(latestUserMessage.content.trim())
    : null;
  const suggested = match ? `I prefer ${match[1].toLowerCase()}.` : "";
  return <section className={styles.section} aria-label="Scoped memories">
    <div><button type="button" className={styles.secondary} aria-expanded={expanded} onClick={() => setExpanded((value) => !value)}>
      {expanded ? "Hide memories" : "Manage memories"}{selected.length ? ` (${selected.length} selected)` : ""}
    </button></div>
    {expanded && <>
      <p>Echo saves only what you add. Select up to four memories to share with the displayed reply providers. Don’t save passwords, access keys, or other secrets.</p>
      {!online && <p role="status">Reconnect to manage memories.</p>}
      {error && <p role="alert">{error}</p>}
      {online && !page && !error && <p role="status">Loading memories…</p>}
      {page && <>
        <div>
          <label className={library.filter}><input type="checkbox" checked={page.suggest} disabled={unavailable}
            onChange={async (event) => {
              const suggest = event.target.checked;
              setSaving(true);
              setError("");
              try {
                await request("/preferences", { method: "PUT", body: JSON.stringify({ suggest }) }, "memories");
                setPage((current) => current && { ...current, suggest });
                setRefresh((value) => value + 1);
              } catch (failure) {
                setError(failure instanceof Error ? failure.message : "Echo couldn’t save your suggestion setting.");
              } finally { setSaving(false); }
            }} /> Suggest memories</label>
          <p>Suggest reply formats, units and time formats from explicit preferences in your latest message. Echo checks on this device and saves nothing until you choose Remember.</p>
        </div>
        {suggested && !page.memories.some(({ content }) => content === suggested) && <div className={`${styles.section} ${library.actions}`} role="group" aria-label="Suggested memory">
          <p>{suggested}</p>
          <button type="button" className={styles.secondary} disabled={unavailable} onClick={() => {
            if (!draft.current) return;
            draft.current.focus();
            if (draft.current.value.trim()) { setError("Clear or save the current memory draft before using a suggestion."); return; }
            draft.current.value = suggested;
            setError("");
            setDismissed(latestUserMessage?.id);
          }}>Review suggestion</button>
          <button type="button" className={styles.textLink} disabled={unavailable}
            onClick={() => setDismissed(latestUserMessage?.id)}>Dismiss</button>
        </div>}
        <form className={`${styles.form} ${library.composer}`} onSubmit={save}>
          <label>Memory to save<textarea ref={draft} name="content" required rows={2} maxLength={1200} disabled={unavailable} /></label>
          <label className={library.filter}>Memory scope <select name="scope" defaultValue="conversation" disabled={unavailable}>
            <option value="conversation">This chat only</option>
            {page.projectId && <option value="project">This project</option>}
            <option value="personal">Personal</option>
          </select></label>
          <label className={library.privacyToggle}><input type="checkbox" name="privateOnly" disabled={unavailable} /> Keep out of model replies</label>
          <div><button type="submit" className={styles.secondary} disabled={unavailable}>Remember</button></div>
        </form>
        {!page.memories.length && <p>No memories in this view.</p>}
        <ul className={library.messages}>
          {page.memories.map((memory) => {
            const checked = selected.some(({ id, revision }) => id === memory.id && revision === memory.revision);
            return <li key={memory.id}>
              <span className={styles.eyebrow}>{memory.conversationId ? "This chat" : memory.projectId ? "This project" : "Personal"}</span>
              {editing === memory.id ? <form className={`${styles.form} ${library.composer}`} onSubmit={(event) => void save(event, memory)}>
                <label>Edit memory<textarea name="content" defaultValue={memory.content} required maxLength={1200} rows={2} /></label>
                <label className={library.privacyToggle}><input type="checkbox" name="privateOnly" defaultChecked={memory.privateOnly}
                  disabled={unavailable} /> Keep out of model replies</label>
                <div className={library.actions}><button className={styles.secondary} disabled={unavailable}>Save memory</button>
                  <button type="button" className={styles.textLink} onClick={() => setEditing(null)}>Cancel edit</button></div>
              </form> : <>
                <p>{memory.content}</p>
                <div className={library.actions}>
                  {memory.privateOnly && <span className={styles.eyebrow}>Kept out of model replies</span>}
                  {canSelect && !memory.privateOnly && <label><input type="checkbox" checked={checked} disabled={unavailable || (!checked && selected.length >= 4)}
                    aria-label={`Use memory in next reply: ${memory.content}`} onChange={(event) => {
                      const next = selected.filter(({ id }) => id !== memory.id);
                      if (event.target.checked) next.push({ id: memory.id, revision: memory.revision });
                      onSelect(next);
                    }} /> Use in next reply</label>}
                  <button type="button" className={styles.textLink} disabled={unavailable} onClick={() => { setEditing(memory.id); setForgetting(null); }}>Edit</button>
                  <button type="button" className={styles.textLink} disabled={unavailable} onClick={() => setForgetting(memory.id)}>Forget</button>
                </div>
                {forgetting === memory.id && <div className={library.actions}>
                  <p>This removes the saved memory. It won’t change past transcripts.</p>
                  <button type="button" className={styles.deleteLink} disabled={unavailable}
                    onClick={() => void write(memory, "DELETE", { revision: memory.revision })}>Forget memory</button>
                  <button type="button" className={styles.textLink} onClick={() => setForgetting(null)}>Keep memory</button>
                </div>}
              </>}
            </li>;
          })}
        </ul>
        {(offset > 0 || page.nextOffset !== null) && <div className={library.actions}>
          <button type="button" className={styles.secondary} disabled={unavailable || offset === 0} onClick={() => setOffset(Math.max(0, offset - 30))}>Previous memories</button>
          <button type="button" className={styles.secondary} disabled={unavailable || page.nextOffset === null} onClick={() => setOffset(page.nextOffset ?? 0)}>Next memories</button>
        </div>}
      </>}
    </>}
  </section>;
}
