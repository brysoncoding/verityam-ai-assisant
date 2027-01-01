"use client";

import { useRef, useState, type FormEvent } from "react";
import styles from "../account/account.module.css";
import library from "./library.module.css";
import ProjectFiles from "./ProjectFiles";

export type ProjectSummary = { id: string; name: string; description: string; color: string; icon: string; revision: number };
type Project = ProjectSummary & { instructions: string };
export type ProjectRequest = <T>(path: string, init?: RequestInit) => Promise<T>;

export default function Projects({ accountId, projects, request, onChange }: {
  accountId: string;
  projects: ProjectSummary[];
  request: ProjectRequest;
  onChange: () => void;
}) {
  const [current, setCurrent] = useState<Project | null>(null);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const draftId = useRef<string | null>(null);
  const matches = projects.filter((project) => `${project.name}\n${project.description}`.toLowerCase().includes(search.trim().toLowerCase()));

  async function open(id: string) {
    setError("");
    setNotice("");
    if (!id) { setCurrent(null); return; }
    setBusy(true);
    try {
      const { project } = await request<{ project: Project }>(`/${id}`);
      setCurrent(project);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Echo couldn’t load the project.");
    } finally {
      setBusy(false);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    const { name, description, instructions, color, icon } = Object.fromEntries(new FormData(event.currentTarget));
    try {
      if (!current && !draftId.current) draftId.current = crypto.randomUUID();
      const { project } = await request<{ project: Project }>(current ? `/${current.id}` : "", {
        method: current ? "PATCH" : "POST",
        body: JSON.stringify({ name, description, instructions, color, icon,
          ...(current ? { revision: current.revision } : { id: draftId.current }) }),
      });
      draftId.current = null;
      setCurrent(project);
      setSearch("");
      setNotice(current ? "Project updated." : "Project created.");
      onChange();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Echo couldn’t save the project.");
    } finally {
      setBusy(false);
    }
  }

  return <details className={`${styles.panel} ${library.projects}`}>
    <summary>Projects</summary>
    <div className={library.projectWorkspace}>
      <div className={styles.section}>
        <p>Group account chats by project. Echo uses these instructions only when you request a reply in a chat in this project.</p>
        {projects.length > 0 && <label className={styles.form}>Find a project
          <input type="search" maxLength={100} value={search} onChange={(event) => setSearch(event.target.value)} />
        </label>}
        <label className={library.filter}>Edit a project <select value={current?.id ?? ""} disabled={busy} onChange={(event) => void open(event.target.value)}>
          <option value="">New project</option>
          {current && !matches.some(({ id }) => id === current.id) && <option value={current.id}>{current.name}</option>}
          {matches.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select></label>
      </div>
      <form className={styles.form} key={current ? `${current.id}:${current.revision}` : "new"} onSubmit={save}>
        <h3>{current ? "Edit project" : "Create a project"}</h3>
        <label>Name<input name="name" required maxLength={100} defaultValue={current?.name} /></label>
        <label>Description<textarea name="description" rows={2} maxLength={2000} defaultValue={current?.description} /></label>
        <label>Project instructions<textarea name="instructions" rows={3} maxLength={12000} defaultValue={current?.instructions} /></label>
        <div className={library.actions}>
          <label>Color<input type="color" name="color" defaultValue={current?.color ?? "#3b82f6"} /></label>
          <label className={library.filter}>Icon <select name="icon" defaultValue={current?.icon ?? "folder"}>
            <option value="folder">Folder</option><option value="book">Book</option><option value="code">Code</option>
            <option value="star">Star</option><option value="compass">Compass</option>
          </select></label>
        </div>
        {error && <p className={styles.error} role="alert">{error}</p>}
        {notice && <p className={styles.notice} role="status">{notice}</p>}
        <button type="submit" className={styles.primary} disabled={busy}>{current ? "Save project" : "Create project"}</button>
      </form>
      {current && <ProjectFiles key={current.id} projectId={current.id} accountId={accountId} />}
    </div>
  </details>;
}
