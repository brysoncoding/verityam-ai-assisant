"use client";

import { useEffect, useState } from "react";
import { defaultReplyStyle, type ReplyStyle } from "../lib/reply-style";
import styles from "./account.module.css";

const path = "/api/account/reply-style";
const options = { humor: ["Humor", "No jokes", "Playful"], energy: ["Energy", "Calm", "Enthusiastic"],
  formality: ["Formality", "Casual", "Professional"], detail: ["Detail", "Brief", "Detailed"] } satisfies Record<keyof ReplyStyle, string[]>;

export default function ReplyStyleSettings({ accountId }: { accountId: string }) {
  const [open, setOpen] = useState(false);
  const [style, setStyle] = useState<ReplyStyle | null>(null);
  const [pending, setPending] = useState(false);
  const [retry, setRetry] = useState(0);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open || style) return;
    const controller = new AbortController();
    void fetch(path, { headers: { "X-Echo-Account": accountId }, signal: controller.signal }).then(async (response) => {
      if (!response.ok) throw new Error();
      const data: { style: ReplyStyle } = await response.json();
      if (!controller.signal.aborted) setStyle(data.style);
    }).catch(() => { if (!controller.signal.aborted) setError("Echo couldn’t load your reply style."); });
    return () => controller.abort();
  }, [accountId, open, retry, style]);

  return <details className={styles.replySettings} onToggle={(event) => {
    setOpen(event.currentTarget.open);
    if (!style) setError("");
  }}>
    <summary>Reply style</summary>
    <div className={styles.section}>
      <p>Choose how Echo writes replies in account chats. These settings follow your account.</p>
      {notice && <p className={styles.notice} role="status">{notice}</p>}
      {error && <p className={styles.error} role="alert">{error}</p>}
      {!style ? error ? <button type="button" className={styles.secondary}
        onClick={() => { setError(""); setRetry((value) => value + 1); }}>Retry reply style</button> : <p role="status">Loading reply style…</p>
        : <form className={styles.form} onSubmit={async (event) => {
          event.preventDefault();
          if (pending) return;
          setPending(true);
          setError("");
          setNotice("");
          try {
            const response = await fetch(path, { method: "PUT", headers: { "X-Echo-Account": accountId, "Content-Type": "application/json" },
              body: JSON.stringify(style) });
            if (!response.ok) throw new Error();
            setNotice("Reply style saved.");
          } catch { setError("Echo couldn’t save your reply style. Try again."); }
          finally { setPending(false); }
        }}>
          {(Object.keys(options) as (keyof ReplyStyle)[]).map((key) => <label key={key}>{options[key][0]}
            <select name={key} value={style[key]} disabled={pending} onChange={(event) => {
              setStyle({ ...style, [key]: event.target.value }); setNotice("");
            }}>
              <option value="less">{options[key][1]}</option>
              <option value="balanced">Balanced</option>
              <option value="more">{options[key][2]}</option>
            </select>
          </label>)}
          <button type="submit" className={styles.primary} disabled={pending}>{pending ? "Saving…" : "Save reply style"}</button>
          <button type="button" className={styles.secondary} disabled={pending} onClick={() => {
            setStyle(defaultReplyStyle); setNotice("");
          }}>Reset selections</button>
        </form>}
    </div>
  </details>;
}
