"use client";

import { useState } from "react";
import { maxTaskNoteLength, replyContext } from "../lib/reply-context";
import styles from "../account/account.module.css";
import library from "./library.module.css";

export const defaultContext = { excluded: [] as string[], recalled: [] as string[], taskNote: "" };

export default function ReplyContext({ messages, value, onChange, disabled, online, model, summarize }: {
  messages: { id: string; role: "user" | "assistant"; content: string }[];
  value: typeof defaultContext;
  onChange: (value: typeof defaultContext) => void;
  disabled: boolean;
  online: boolean;
  model: { id: string; providers: string[] };
  summarize: () => Promise<{ summary: string }>;
}) {
  const [expanded, setExpanded] = useState(false);
  const [visible, setVisible] = useState(24);
  const [draft, setDraft] = useState<{ key: string; text: string } | null>(null);
  const [summarizing, setSummarizing] = useState(false);
  const [summaryError, setSummaryError] = useState("");
  const chosen = replyContext(messages, value.excluded, value.recalled);
  const included = new Map(chosen.map(({ id, content }) => [id, content]));
  const summaryKey = JSON.stringify([model.id, value.excluded, value.recalled]);
  const summary = draft?.key === summaryKey ? draft.text : "";
  const recallOverflow = value.recalled.some((id) => !included.has(id));
  return <div className={styles.section}>
    <div><button type="button" className={styles.secondary} aria-expanded={expanded} onClick={() => setExpanded((open) => !open)}>
      {expanded ? "Hide reply context" : "Review reply context"} ({chosen.length} {chosen.length === 1 ? "message" : "messages"})
    </button></div>
    {expanded && <>
      <p>Echo starts with the latest message, then makes room for recalled messages and recent turns. These choices apply to one reply and don’t change the transcript.</p>
      <ul className={`${library.messages} ${library.contextTurns}`} aria-label="Messages in reply context">
        {messages.slice(-visible).reverse().map((message, index) => {
          const number = messages.length - index;
          const state = value.excluded.includes(message.id) ? "exclude" : value.recalled.includes(message.id) ? "recall" : "auto";
          const sent = included.get(message.id);
          const shown = sent ?? message.content;
          return <li key={message.id}>
            <span className={styles.eyebrow}>{number} · {message.role === "user" ? "You" : "Echo"} · {sent === undefined ? "Not sent" : sent !== message.content ? "Included in part" : "Included"}</span>
            <p>{shown.length > 160 ? `${shown.slice(0, 160).toWellFormed()}…` : shown}</p>
            {index !== 0 && <label className={library.filter}>Context for message {number} <select value={state} disabled={disabled}
              onChange={(event) => {
                const next = event.target.value;
                const excluded = value.excluded.filter((id) => id !== message.id);
                const recalled = value.recalled.filter((id) => id !== message.id);
                if (next === "exclude") excluded.push(message.id);
                if (next === "recall") recalled.push(message.id);
                onChange({ excluded, recalled, taskNote: value.taskNote === summary ? "" : value.taskNote });
              }}>
              <option value="auto">Auto</option>
              <option value="exclude">Exclude</option>
              <option value="recall" disabled={state !== "recall" && value.recalled.length >= 4}>Recall first</option>
            </select></label>}
          </li>;
        })}
      </ul>
      {visible < messages.length && <div><button type="button" className={styles.textLink} onClick={() => setVisible((count) => count + 24)}>Show older messages</button></div>}
      {recallOverflow && <p role="status">A recalled message doesn’t fit. Remove it from recall before generating.</p>}
      <div className={styles.section}>
        <p>Summarizing sends the included messages to {model.providers[0]} only, without files, memories, project instructions or your task note.</p>
        <div><button type="button" className={styles.secondary}
          disabled={disabled || !online || summarizing || chosen.length < 2 || recallOverflow}
          onClick={async () => {
            setSummarizing(true);
            setSummaryError("");
            try { setDraft({ key: summaryKey, text: (await summarize()).summary }); }
            catch (failure) { setSummaryError(failure instanceof Error ? failure.message : "Echo couldn’t generate a summary."); }
            finally { setSummarizing(false); }
          }}>{summarizing ? "Summarizing…" : summary ? "Refresh summary" : "Summarize reviewed messages"}</button></div>
        {summaryError && <p className={styles.error} role="alert">{summaryError}</p>}
        {summary && <>
          <p className={library.replyText} role="status">{summary}</p>
          <div><button type="button" className={styles.textLink} disabled={disabled || !!value.taskNote.trim()}
            onClick={() => onChange({ ...value, taskNote: summary })}>Use summary as task note</button></div>
          {value.taskNote.trim() && value.taskNote !== summary && <p>Clear the task note before replacing it with this summary.</p>}
        </>}
      </div>
      <div className={`${styles.form} ${library.composer}`}><label>Task note for this reply only
        <textarea rows={2} maxLength={maxTaskNoteLength} value={value.taskNote} disabled={disabled}
          onChange={(event) => onChange({ ...value, taskNote: event.target.value })} />
        <small>Echo sends this note with the reply request and doesn’t save it as a memory or transcript message.</small>
      </label></div>
    </>}
  </div>;
}
