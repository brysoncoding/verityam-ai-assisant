"use client";

import { useState } from "react";
import { replyContext } from "../lib/reply-context";
import styles from "../account/account.module.css";
import library from "./library.module.css";

export const defaultContext = { excluded: [] as string[], recalled: [] as string[], taskNote: "" };

export default function ReplyContext({ messages, value, onChange, disabled }: {
  messages: { id: string; role: "user" | "assistant"; content: string }[];
  value: typeof defaultContext;
  onChange: (value: typeof defaultContext) => void;
  disabled: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const [visible, setVisible] = useState(24);
  const chosen = replyContext(messages, value.excluded, value.recalled);
  const included = new Map(chosen.map(({ id, content }) => [id, content]));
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
                onChange({ ...value, excluded, recalled });
              }}>
              <option value="auto">Auto</option>
              <option value="exclude">Exclude</option>
              <option value="recall" disabled={state !== "recall" && value.recalled.length >= 4}>Recall first</option>
            </select></label>}
          </li>;
        })}
      </ul>
      {visible < messages.length && <div><button type="button" className={styles.textLink} onClick={() => setVisible((count) => count + 24)}>Show older messages</button></div>}
      {value.recalled.some((id) => !included.has(id)) && <p role="status">A recalled message doesn’t fit. Remove it from recall before generating.</p>}
      <div className={`${styles.form} ${library.composer}`}><label>Task note for this reply only
        <textarea rows={2} maxLength={1200} value={value.taskNote} disabled={disabled}
          onChange={(event) => onChange({ ...value, taskNote: event.target.value })} />
        <small>Echo sends this note with the reply request and doesn’t save it as a memory or transcript message.</small>
      </label></div>
    </>}
  </div>;
}
