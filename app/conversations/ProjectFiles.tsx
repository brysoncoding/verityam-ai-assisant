"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import styles from "../account/account.module.css";
import library from "./library.module.css";

type ProjectFile = { id: string; name: string; byteLength: number; indexedAt: string | null; excerpt: string | null };

export default function ProjectFiles({ projectId, accountId }: { projectId: string; accountId: string }) {
  const base = `/api/project-files/${projectId}`;
  const [files, setFiles] = useState<ProjectFile[] | null>(null);
  const [choice, setChoice] = useState<File | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [confirm, setConfirm] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ file: ProjectFile; text: string; clipped: boolean } | null>(null);
  const [search, setSearch] = useState("");
  const [terms, setTerms] = useState("");
  const [refresh, setRefresh] = useState(0);
  const uploadId = useRef<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${base}?${new URLSearchParams({ q: terms })}`, { signal: controller.signal, headers: { "X-Echo-Account": accountId } }).then(async (response) => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      if (!controller.signal.aborted) setFiles(data.files);
    }).catch((failure) => {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Couldn’t load project files.");
    });
    return () => controller.abort();
  }, [accountId, base, refresh, terms]);

  async function act(action: string, path: string, init: RequestInit, onSuccess: (response: Response) => Promise<void> | void) {
    setBusy(action);
    setError("");
    setNotice("");
    try {
      const response = await fetch(path, { ...init, headers: { ...init.headers, "X-Echo-Account": accountId } });
      if (!response.ok) throw new Error((await response.json().catch(() => null))?.error ?? "Couldn’t access the project file.");
      await onSuccess(response);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Couldn’t access the project file.");
    } finally {
      setBusy("");
    }
  }

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !choice) return;
    if (choice.size === 0 || choice.size > 2 * 1024 * 1024) { setError("Choose a nonempty text file up to 2 MiB."); return; }
    const form = event.currentTarget;
    uploadId.current ??= crypto.randomUUID();
    await act("Uploading file…", `${base}/${uploadId.current}?${new URLSearchParams({ name: choice.name })}`, {
      method: "PUT", headers: { "Content-Type": "application/octet-stream" }, body: choice,
    }, async (response) => {
      const { file } = await response.json() as { file: ProjectFile };
      setFiles((previous) => [file, ...(previous ?? []).filter(({ id }) => id !== file.id)]);
      setSearch("");
      setTerms("");
      uploadId.current = null;
      setChoice(null);
      form.reset();
      setNotice("File uploaded.");
    });
  }

  return <section className={`${styles.section} ${library.projectFiles}`} aria-label="Project files">
    <h3>Project files</h3>
    <p>Upload UTF-8 text, Markdown, CSV or JSON up to 2 MiB. When you request a reply in this project, Echo can send relevant excerpts to the model.</p>
    {error && <p className={styles.error} role="alert">{error}</p>}
    {busy && <p role="status">{busy}</p>}
    {notice && <p className={styles.notice} role="status">{notice}</p>}
    {!files && (error ? <button type="button" className={styles.secondary} onClick={() => { setError(""); setRefresh(refresh + 1); }}>Retry loading files</button> : <p role="status">Loading project files…</p>)}
    {files && <>
      <form className={styles.form} onSubmit={upload}>
        <label>Choose a file<input type="file" accept=".txt,.md,.csv,.json" disabled={Boolean(busy)} onChange={(event) => {
          uploadId.current = null;
          setChoice(event.target.files?.[0] ?? null);
        }} /></label>
        <button className={styles.primary} type="submit" disabled={Boolean(busy) || !choice}>Upload file</button>
      </form>
      {(files.length > 0 || terms) && <form className={styles.form} onSubmit={(event) => {
        event.preventDefault(); setError(""); setTerms(search.trim()); setRefresh((value) => value + 1);
      }}>
        <label>Find files by name or text<input type="search" maxLength={160} value={search} onChange={(event) => setSearch(event.target.value)} /></label>
        <button className={styles.secondary} type="submit" disabled={Boolean(busy)}>Search files</button>
      </form>}
      {!files.length && <p>{terms ? "No files match yet. New uploads may still be processing." : "No files in this project yet."}</p>}
      <ul className={library.projectFileList}>{files.map((file) => <li key={file.id}>
        <p><strong>{file.name}</strong> · {file.byteLength < 1024 ? `${file.byteLength} B` : `${Math.round(file.byteLength / 1024)} KiB`}</p>
        {file.excerpt && <p className={library.fileExcerpt}>{file.excerpt}</p>}
        {!file.indexedAt && <p>File text is waiting to be indexed.</p>}
        <div className={library.actions}>
          <button className={styles.secondary} type="button" disabled={Boolean(busy)} onClick={() => void act("Loading preview…", `${base}/${file.id}`, {}, async (response) => {
            const content = await response.text();
            setPreview({ file, text: content.slice(0, 4000), clipped: content.length > 4000 });
          })}>Preview</button>
          <button className={styles.secondary} type="button" disabled={Boolean(busy)} onClick={() => void act("Preparing download…", `${base}/${file.id}`, {}, async (response) => {
            const url = URL.createObjectURL(await response.blob());
            const link = document.createElement("a");
            link.href = url;
            link.download = file.name;
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
          })}>Download</button>
          <button className={styles.deleteLink} type="button" disabled={Boolean(busy)} onClick={() => setConfirm(file.id)}>Remove</button>
        </div>
        {confirm === file.id && <div className={library.actions}>
          <p>Remove this file from the project?</p>
          <button className={styles.secondary} type="button" disabled={Boolean(busy)} onClick={() => setConfirm(null)}>Cancel</button>
          <button className={styles.danger} type="button" disabled={Boolean(busy)} onClick={() => void act("Removing file…", `${base}/${file.id}`, { method: "DELETE" }, () => {
            setFiles((previous) => previous?.filter(({ id }) => id !== file.id) ?? []);
            if (preview?.file.id === file.id) setPreview(null);
            setConfirm(null);
            setNotice("File removed.");
          })}>Remove file</button>
        </div>}
      </li>)}</ul>
    </>}
    {preview && <div className={styles.section}>
      <h3>Preview: {preview.file.name}</h3>
      <pre className={library.filePreview} tabIndex={0}>{preview.text}</pre>
      {preview.clipped && <p>Preview shortened. Download the file to read the rest.</p>}
      <button className={styles.secondary} type="button" onClick={() => setPreview(null)}>Close preview</button>
    </div>}
  </section>;
}
