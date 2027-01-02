"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { readLocalChats, type ChatSession } from "../lib/local-chats";
import styles from "../account/account.module.css";
import library from "./library.module.css";
import Memories, { type MemoryRef } from "./Memories";
import ProjectLookupActivity from "./ProjectLookupActivity";
import Projects, { type ProjectSummary } from "./Projects";
import ReplyContext, { defaultContext } from "./ReplyContext";
import ReplyMarkdown from "./ReplyMarkdown";
import { useConversationOutbox } from "./useConversationOutbox";
import VoiceControls from "./VoiceControls";

type Summary = { id: string; title: string; state: "active" | "archived" | "deleted"; pinned: boolean; saved: boolean;
  revision: number; rootId: string | null; sourceId: string | null; projectId: string | null };
type ReplyRating = "helpful" | "not-helpful";
type Conversation = Summary & { replyProjectId: string | null; messages: { id: string; role: "user" | "assistant"; content: string;
  feedback?: ReplyRating;
  generatedBy?: { provider: string; model: string };
  sources?: { projectId: string; fileId: string; name: string }[] }[] };
type Listing = { conversations: Summary[]; nextOffset: number | null };

export default function Library({ accountId, modelOptions }: { accountId: string; modelOptions: { id: string; label: string; providers: string[] }[] }) {
  const [choice, setChoice] = useState(modelOptions[0]?.id ?? "");
  const selectedModel = modelOptions.find(({ id }) => id === choice);
  const [view, setView] = useState<Summary["state"] | "saved">("active");
  const [showNavigation, setShowNavigation] = useState(true);
  const [showContext, setShowContext] = useState(true);
  const [searchText, setSearchText] = useState("");
  const [query, setQuery] = useState("");
  const [offset, setOffset] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [listing, setListing] = useState<Listing | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [opened, setOpened] = useState<Conversation | null>(null);
  const [failedId, setFailedId] = useState<string | null>(null);
  const loadFailed = failedId !== null && openId === failedId;
  const [tree, setTree] = useState<{ root: string; branches: Summary[]; nextOffset: number | null } | null>(null);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [projectFilter, setProjectFilter] = useState("");
  const [projectRefresh, setProjectRefresh] = useState(0);
  const [picked, setPicked] = useState<string[]>([]);
  const [local, setLocal] = useState<ChatSession[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [reply, setReply] = useState<{ model: string; text: string } | null>(null);
  const [memories, setMemories] = useState<{ key: string; selected: MemoryRef[] } | null>(null);
  const [context, setContext] = useState<{ key: string; selection: typeof defaultContext } | null>(null);
  const [fileLookup, setFileLookup] = useState<{ key: string; projectId: string } | null>(null);
  const lastMessage = opened?.messages.at(-1);
  const replyScope = opened && lastMessage?.role === "user" ? `${opened.id}:${lastMessage.id}` : "";
  const selectedMemories = memories?.key === replyScope ? memories.selected : [];
  const contextSelection = context?.key === replyScope ? context.selection : defaultContext;
  const replyProject = projects.find(({ id }) => id === opened?.replyProjectId);
  const fileProjectId = fileLookup?.key === replyScope && fileLookup.projectId === replyProject?.id ? fileLookup.projectId : undefined;
  const replyAbort = useRef<AbortController | null>(null);
  const replyKey = useRef<{ messageId: string; replyId: string } | null>(null);
  const openWhenSaved = useRef<string | null>(null);
  const retained = useRef(new Map<string, Conversation>());
  const messageDraft = useRef<HTMLTextAreaElement>(null);

  const onSynced = useCallback((id: string) => {
    if (openWhenSaved.current === id) {
      openWhenSaved.current = null;
      setOpened(null);
      setOpenId(id);
    }
    setRefresh((value) => value + 1);
  }, []);
  const outbox = useConversationOutbox(accountId, onSynced);
  const { online } = outbox;
  const pendingMessage = outbox.pending.some(({ conversationId }) => conversationId === opened?.id);
  useEffect(() => () => replyAbort.current?.abort(), []);

  const request = useCallback(async <T,>(path: string, init?: RequestInit, resource = "conversations"): Promise<T> => {
    const response = await fetch(`/api/${resource}${path}`, {
      ...init,
      headers: { "X-Echo-Account": accountId, ...(init?.body ? { "Content-Type": "application/json" } : {}) },
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) throw new Error(data?.error ?? "Echo couldn’t reach your conversation library.", { cause: response.status });
    return data as T;
  }, [accountId]);
  const projectRequest = useCallback(<T,>(path: string, init?: RequestInit) => request<T>(path, init, "projects"), [request]);

  useEffect(() => {
    if (!online) return;
    const controller = new AbortController();
    async function load() {
      const all = new Map<string, ProjectSummary>();
      let next: number | null = 0;
      while (next !== null && !controller.signal.aborted) {
        const page: { projects: ProjectSummary[]; nextOffset: number | null } = await projectRequest(`?offset=${next}`, { signal: controller.signal });
        for (const project of page.projects) all.set(project.id, project);
        next = page.nextOffset;
      }
      if (!controller.signal.aborted) setProjects([...all.values()]);
    }
    void load().catch((failure: Error) => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [online, projectRefresh, projectRequest]);

  useEffect(() => {
    if (!online) { setLoading(false); return; }
    const controller = new AbortController();
    const params = new URLSearchParams({ state: view === "saved" ? "active" : view, q: query, offset: String(offset) });
    if (view === "saved") params.set("saved", "true");
    if (projectFilter) params.set("project", projectFilter);
    setLoading(true);
    request<Listing>(`?${params}`, { signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) setListing(data); })
      .catch((failure: Error) => { if (!controller.signal.aborted) setError(failure.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [offset, online, projectFilter, query, refresh, request, view]);

  useEffect(() => {
    if (!openId || !online) return;
    const controller = new AbortController();
    request<{ conversation: Conversation }>(`/${openId}`, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20_000)]) })
      .then(({ conversation }) => {
        if (!controller.signal.aborted) {
          if (!retained.current.has(openId) && retained.current.size >= 16) retained.current.delete(retained.current.keys().next().value!);
          retained.current.set(openId, conversation);
          setOpened(conversation);
          setFailedId(null);
        }
      })
      .catch((failure: Error) => {
        if (!controller.signal.aborted) {
          if (failure.cause === 401 || failure.cause === 403 || failure.cause === 404) {
            retained.current.delete(openId);
            setOpened(null);
            setOpenId(null);
            setError(failure.message);
          } else setFailedId(openId);
        }
      });
    return () => controller.abort();
  }, [openId, online, refresh, request]);

  const root = opened?.rootId ?? opened?.id;
  useEffect(() => {
    if (!root || !online) return;
    const controller = new AbortController();
    request<{ branches: Summary[]; nextOffset: number | null }>(`/${root}/branches`, { signal: controller.signal })
      .then((result) => { if (!controller.signal.aborted) setTree({ root, ...result }); })
      .catch((failure: Error) => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [root, online, refresh, request]);

  const currentTree = tree?.root === root ? tree : null;
  const branches = currentTree?.branches ?? [];

  function openConversation(id: string) {
    if (openId === id) {
      if (loadFailed && online) { setFailedId(null); setRefresh((value) => value + 1); }
      return;
    }
    const cached = retained.current.get(id);
    if (!online && !cached) { setError("Open this transcript when you’re back online."); return; }
    openWhenSaved.current = null;
    setCreating(false);
    setEditing(null);
    setRemoving(null);
    setFailedId(null);
    setError("");
    setOpened(cached ?? null);
    setOpenId(id);
  }

  async function saveMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const content = String(new FormData(form).get("message") ?? "").trim().toWellFormed();
    if (busy || (!creating && opened?.state !== "active")) return;
    if (!content || content.includes("\0")) { setError("Enter a message without empty or unsupported characters."); return; }
    setBusy(true);
    setError("");
    try {
      const id = await outbox.queue(content, creating ? undefined : opened ?? undefined);
      if (creating) { openWhenSaved.current = id; setCreating(false); }
      form.reset();
    } catch (failure) {
      setError(failure instanceof DOMException && failure.name === "ConstraintError"
        ? "There’s already a pending message for this chat. Wait for it to sync first."
        : "Echo couldn’t save this message on the browser. Your draft is still here.");
    } finally { setBusy(false); }
  }

  async function loadBranches() {
    if (!currentTree || currentTree.nextOffset === null || busy) return;
    setBusy(true);
    setError("");
    try {
      const data = await request<{ branches: Summary[]; nextOffset: number | null }>(`/${currentTree.root}/branches?offset=${currentTree.nextOffset}`);
      setTree({ ...data, root: currentTree.root, branches: [...currentTree.branches,
        ...data.branches.filter(({ id }) => !currentTree.branches.some((branch) => branch.id === id))] });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Echo couldn’t load more branches.");
    } finally {
      setBusy(false);
    }
  }

  async function copyConversation(operation: "fork" | "promote", through?: string, content?: string) {
    if (!opened || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { conversation } = await request<{ conversation: Summary }>(`/${opened.id}/${operation}`, {
        method: "POST", body: JSON.stringify({ id: crypto.randomUUID(), revision: opened.revision,
          ...(operation === "fork" ? { through: through ?? null, title: `Branch ${branches.length + 1}`,
            ...(content ? { append: [{ id: crypto.randomUUID(), role: "user", content }] } : {}) } : {}) }),
      });
      openConversation(conversation.id);
      setRefresh((value) => value + 1);
      setNotice(operation === "fork" ? "Created a branch. The source conversation is unchanged." : "Copied the branch into an independent conversation.");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Echo couldn’t copy the conversation.");
    } finally {
      setBusy(false);
    }
  }

  async function generateReply() {
    const last = opened?.messages.at(-1);
    if (!online || busy || !opened || last?.role !== "user" || !selectedModel || replyAbort.current) return;
    const controller = new AbortController();
    replyAbort.current = controller;
    if (replyKey.current?.messageId !== last.id) replyKey.current = { messageId: last.id, replyId: crypto.randomUUID() };
    setBusy(true);
    setError("");
    setNotice("");
    setReply({ model: "", text: "" });
    try {
      const response = await fetch(`/api/conversation-reply/${opened.id}`, {
        method: "POST", signal: controller.signal, headers: { "X-Echo-Account": accountId, "Content-Type": "application/json" },
        body: JSON.stringify({ revision: opened.revision, ...replyKey.current, choice, providers: selectedModel.providers,
          memories: selectedMemories, ...contextSelection, taskNote: contextSelection.taskNote.toWellFormed(), fileProjectId }),
      });
      if (!response.ok || !response.body || !response.headers.get("content-type")?.startsWith("application/x-ndjson")) {
        const result = await response.json().catch(() => null);
        if (!response.ok || !result?.saved) throw new Error(result?.error ?? "Echo couldn’t start the reply.");
      } else {
        const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
        let buffer = "";
        let saved = false;
        try {
          while (true) {
            const chunk = await reader.read();
            if (chunk.done) break;
            const lines = (buffer + chunk.value).split("\n");
            buffer = lines.pop() ?? "";
            for (const line of lines) {
              const { error, text, model, provider, fallback, saved: complete } = JSON.parse(line);
              if (error) throw new Error(error);
              if (model) setReply((previous) => ({ model: `${fallback ? "Fallback to " : ""}${provider} · ${model}`, text: previous?.text ?? "" }));
              if (text) setReply((previous) => ({ model: previous?.model ?? "", text: (previous?.text ?? "") + text }));
              saved ||= complete === true;
            }
          }
        } finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
        if (!saved) throw new Error("The reply stopped before Echo could confirm it was saved.");
      }
      setMemories(null);
      setContext(null);
      setFileLookup(null);
      setNotice("Reply saved.");
    } catch (failure) {
      if (controller.signal.aborted) setNotice("Stopped the reply. Your message is still saved.");
      else setError(failure instanceof Error ? failure.message : "Echo couldn’t finish the reply.");
    } finally {
      replyAbort.current = null;
      setReply(null);
      setBusy(false);
      setRefresh((value) => value + 1);
    }
  }

  function toggleLocal() {
    setError("");
    setNotice("");
    setPicked([]);
    try { setLocal(local === null ? readLocalChats(window.localStorage) : null); }
    catch { setError("Echo couldn’t read chats saved on this browser."); }
  }

  async function importSelected() {
    if (!local || !picked.length || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    let copied = 0;
    try {
      for (const chat of local.filter(({ id }) => picked.includes(id))) {
        await request("", { method: "POST", body: JSON.stringify({
          id: chat.id, title: chat.title.toWellFormed(), messages: chat.messages.map(({ role, content }) => ({
            id: crypto.randomUUID(), role, content,
          })),
        }) });
        copied++;
        setPicked((remaining) => remaining.filter((id) => id !== chat.id));
      }
      setLocal(null);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Echo couldn’t import the selected chats.");
    } finally {
      if (copied) {
        setNotice(`${copied === 1 ? "1 chat is" : `${copied} chats are`} in your account. The copies in this browser are unchanged.`);
        setView("active");
        setProjectFilter("");
        setSearchText("");
        setQuery("");
        setOffset(0);
        setRefresh((value) => value + 1);
      }
      setBusy(false);
    }
  }

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setOffset(0);
    setQuery(searchText.trim());
  }

  function copyMessage(content: string) {
    setError("");
    setNotice("");
    void navigator.clipboard.writeText(content).then(() => setNotice("Message copied."), () => setError("Select the message text to copy it."));
  }

  async function change(patch: Partial<Pick<Summary, "title" | "state" | "saved" | "pinned" | "projectId">> & {
    removeMessageId?: string; replyFeedback?: { messageId: string; rating: ReplyRating | null };
  }) {
    if (!opened || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { conversation } = await request<{ conversation: Summary & { messages?: Conversation["messages"] } }>(`/${opened.id}`, { method: "PATCH", body: JSON.stringify({
        revision: opened.revision, writeId: crypto.randomUUID(), ...patch,
      }) });
      const updated = { ...opened, ...conversation, messages: conversation.messages ?? opened.messages };
      retained.current.set(opened.id, updated);
      setOpened(updated);
      if (patch.removeMessageId) {
        replyKey.current = null;
        setMemories(null);
        setContext(null);
        setFileLookup(null);
        setRemoving(null);
      }
      setNotice(patch.removeMessageId ? "Message removed from this chat." : patch.replyFeedback
        ? patch.replyFeedback.rating ? "Private feedback saved." : "Private feedback cleared." : "Conversation updated.");
      setRefresh((value) => value + 1);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The conversation couldn’t be changed.");
      setRefresh((value) => value + 1);
    } finally {
      setBusy(false);
    }
  }

  return <div className={library.layout} data-navigation={showNavigation} data-context={showContext}>
    <header className={library.workspaceBar}>
      <div><span className={styles.eyebrow}>Echo Assistant</span><h1>{opened?.title ?? "Conversations"}</h1></div>
      <div className={library.actions}>
        <button type="button" className={styles.secondary} aria-controls="echo-navigation" aria-expanded={showNavigation}
          onClick={() => setShowNavigation((visible) => !visible)}>{showNavigation ? "Hide library" : "Show library"}</button>
        <button type="button" className={styles.secondary} aria-controls="echo-context" aria-expanded={showContext}
          onClick={() => setShowContext((visible) => !visible)}>{showContext ? "Hide context" : "Show context"}</button>
      </div>
    </header>
    {(error || outbox.error || notice || !online) && <div className={`${styles.panel} ${library.workspaceNotice}`}>
      {(error || outbox.error) && <p className={styles.error} role="alert">{error || outbox.error}</p>}
      {notice && <p className={styles.notice} role="status">{notice}</p>}
      {!online && <p className={styles.notice} role="status">Offline. Opened chats are available in this tab. New messages sync when you reconnect.</p>}
    </div>}
    <aside id="echo-navigation" aria-label="Account library" hidden={!showNavigation} className={library.navigation}>
    <details className={`${styles.panel} ${library.import}`}>
      <summary>Chats on this browser</summary>
      <p>Copy only the chats you select. This doesn’t move or remove the originals, or import memories.</p>
      <button type="button" className={styles.secondary} aria-expanded={local !== null} disabled={busy} onClick={toggleLocal}>
        {local === null ? "Choose local chats" : "Close local chat picker"}
      </button>
      {local !== null && (local.length ? <>
        <fieldset disabled={busy} className={library.picker}>
          <legend>Select chats to copy</legend>
          {local.map(({ id, title }) => <label key={id}>
            <input type="checkbox" checked={picked.includes(id)} onChange={(event) => setPicked(event.target.checked
              ? [...picked, id] : picked.filter((value) => value !== id))} />
            <span>{title}</span>
          </label>)}
        </fieldset>
        <button type="button" className={styles.primary} disabled={!picked.length || busy} onClick={() => void importSelected()}>
          {busy ? "Copying…" : "Copy selected chats to account"}
        </button>
      </> : <p>No saved chats were found in this browser.</p>)}
    </details>
    <Projects accountId={accountId} projects={projects} request={projectRequest} onChange={() => setProjectRefresh((value) => value + 1)} />
    <div className={`${styles.panel} ${library.list}`}>
      <h2>Account library</h2>
      <button type="button" className={styles.primary} disabled={busy} onClick={() => {
        openWhenSaved.current = null;
        setRemoving(null);
        setCreating(true); setOpenId(null); setOpened(null); setError("");
      }}>New account chat</button>
      {outbox.pending.length > 0 && <section aria-label="Pending messages" className={styles.section}>
        <h3>Pending messages</h3>
        <ul className={library.projectFileList}>{outbox.pending.map((send) => <li key={send.id}>
          <p><strong>{send.title}</strong> · {outbox.problems[send.id] ? "Needs attention" : "Waiting to sync"}</p>
          <p>{send.content}</p>
          {outbox.problems[send.id] && <p className={styles.error}>{outbox.problems[send.id].text}</p>}
          <div className={library.actions}>
            <button type="button" className={styles.secondary} disabled={busy} onClick={() => copyMessage(send.content)}>Copy message</button>
            {outbox.problems[send.id]?.canCopyToNew && <button type="button" className={styles.secondary} disabled={busy} onClick={async () => {
              setBusy(true);
              try { openWhenSaved.current = await outbox.queue(send.content, undefined, send); }
              catch { setError("Couldn’t save a separate chat. Your message is still pending."); }
              finally { setBusy(false); }
            }}>Save as new chat</button>}
          </div>
        </li>)}</ul>
        <button type="button" className={styles.secondary} disabled={!online || busy} onClick={outbox.retry}>Retry sync</button>
      </section>}
      <form className={`${styles.form} ${library.search}`} onSubmit={search}>
        <label>Search chats<input type="search" maxLength={160} value={searchText} onChange={(event) => setSearchText(event.target.value)} /></label>
        <button type="submit" className={styles.secondary}>Search</button>
      </form>
      <label className={library.filter}>Show <select value={view} onChange={(event) => {
        setView(event.target.value as typeof view);
        setOffset(0);
        setError("");
      }}>
        <option value="active">Active</option><option value="saved">Saved</option>
        <option value="archived">Archived</option><option value="deleted">Recently deleted</option>
      </select></label>
      {projects.length > 0 && <label className={library.filter}>Project filter <select id="project-filter" value={projectFilter} onChange={(event) => {
        setProjectFilter(event.target.value);
        setOffset(0);
        setError("");
      }}>
        <option value="">All projects</option><option value="none">Unassigned</option>
        {projects.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </select></label>}
      {loading ? <p role="status">Loading conversations…</p> : listing && (listing.conversations.length ? <ul className={library.results}>
        {listing.conversations.map((chat) => <li key={chat.id}>
          <button type="button" className={styles.secondary} aria-pressed={chat.id === root || chat.id === openId} disabled={busy}
            onClick={() => openConversation(chat.id)}>{chat.pinned && <span aria-label="Pinned">◆ </span>}{chat.title}</button>
        </li>)}
      </ul> : <p>{query ? "No conversations match this search." : "No conversations here yet."}</p>)}
      {listing && (offset > 0 || listing.nextOffset !== null) && <div className={library.actions}>
        <button type="button" className={styles.secondary} disabled={offset === 0 || loading} onClick={() => setOffset(offset - 50)}>Previous page</button>
        <button type="button" className={styles.secondary} disabled={listing.nextOffset === null || loading}
          onClick={() => setOffset(listing.nextOffset ?? offset)}>Next page</button>
      </div>}
    </div>
    </aside>
    <section className={`${styles.panel} ${library.transcript}`} aria-label="Conversation transcript">
      {loadFailed && <div className={styles.section}>
        <p className={styles.error} role="alert">{opened ? "Couldn’t refresh this conversation. The last opened version is still available here." : "Couldn’t load this conversation."}</p>
        <div><button type="button" className={styles.secondary} disabled={!online || busy}
          onClick={() => openConversation(failedId)}>Retry conversation</button></div>
      </div>}
      {opened ? <>
        <span className={styles.eyebrow}>{opened.state === "deleted" ? "Recently deleted" : opened.state}</span>
        <h2>{opened.title}</h2>
        {(branches.length > 0 || opened.rootId) && <div className={library.actions}>
          <label className={library.filter}>Branch <select value={opened.id} disabled={busy} onChange={(event) => openConversation(event.target.value)}>
            <option value={root}>Original conversation</option>
            {!branches.some(({ id }) => id === opened.id) && opened.rootId && <option value={opened.id}>{opened.title}</option>}
            {branches.map((branch) => <option key={branch.id} value={branch.id}>
              {branch.title}{branch.sourceId !== root ? ` (from ${branches.find(({ id }) => id === branch.sourceId)?.title ?? "another branch"})` : ""}
              {branch.state === "deleted" && " · In trash"}
            </option>)}
          </select></label>
          {currentTree?.nextOffset != null && <button type="button" className={styles.secondary} disabled={busy} onClick={() => void loadBranches()}>More branches</button>}
          {opened.rootId && opened.state === "active" && <button type="button" className={styles.secondary} disabled={busy}
            onClick={() => void copyConversation("promote")}>Copy as separate chat</button>}
        </div>}
        <div className={library.actions}>
          <a className={styles.secondary} download href={`/api/conversations/${opened.id}?export=markdown`}>Markdown</a>
          <a className={styles.secondary} download href={`/api/conversations/${opened.id}?export=json`}>JSON</a>
        </div>
        {opened.state === "deleted" ? <button type="button" className={styles.secondary} disabled={busy} onClick={() => void change({ state: "active" })}>Restore chat</button> : <>
          <form key={opened.id + opened.title} className={`${styles.form} ${library.search} ${library.rename}`} onSubmit={(event) => {
            event.preventDefault();
            void change({ title: String(new FormData(event.currentTarget).get("title")).trim() });
          }}>
            <label>Title<input name="title" required maxLength={160} defaultValue={opened.title} /></label>
            <button type="submit" className={styles.secondary} disabled={busy}>Rename</button>
          </form>
          {!opened.rootId && projects.length > 0 && <label className={library.filter}>Chat project <select id="chat-project" value={opened.projectId ?? ""}
            disabled={busy} onChange={(event) => void change({ projectId: event.target.value || null })}>
            <option value="">Unassigned</option>
            {projects.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select></label>}
          <div className={library.actions}>
            <button type="button" className={styles.secondary} disabled={busy} onClick={() => void change({ pinned: !opened.pinned })}>{opened.pinned ? "Unpin" : "Pin"}</button>
            <button type="button" className={styles.secondary} disabled={busy} onClick={() => void change({ saved: !opened.saved })}>{opened.saved ? "Unsave" : "Save"}</button>
            <button type="button" className={styles.secondary} disabled={busy} onClick={() => void change({ state: opened.state === "archived" ? "active" : "archived" })}>
              {opened.state === "archived" ? "Unarchive" : "Archive"}
            </button>
            <button type="button" className={styles.deleteLink} disabled={busy} onClick={() => void change({ state: "deleted" })}>Move to trash</button>
          </div>
        </>}
        {opened.messages.length ? <ol className={library.messages} aria-label="Messages">
          {opened.messages.map((message, index) => <li key={message.id} data-role={message.role}>
            <span className={styles.eyebrow}>{message.role === "user" ? "You" : "Echo"}</span>
            {message.role === "assistant" ? <ReplyMarkdown content={message.content} copy={copyMessage} /> : <p>{message.content}</p>}
            {message.generatedBy && <span className={styles.eyebrow}>{message.generatedBy.provider} · {message.generatedBy.model}</span>}
            {!!message.sources?.length && <div className={library.actions} aria-label="Project files provided with this reply">
              <span className={styles.eyebrow}>Project sources</span>
              {message.sources.map(({ projectId, fileId, name }) => <a key={fileId} className={styles.textLink} download={name}
                href={`/api/project-files/${projectId}/${fileId}`}>{name}</a>)}
            </div>}
            <div className={library.actions}>
              <button type="button" className={styles.textLink} aria-label={`Copy message ${index + 1}`}
                onClick={() => copyMessage(message.content)}>Copy</button>
              {opened.state === "active" && <>
                <button type="button" className={styles.textLink} disabled={busy || !online}
                  aria-label={`Branch after message ${index + 1}`} onClick={() => void copyConversation("fork", message.id)}>Branch here</button>
                {message.role === "user" && <button type="button" className={styles.textLink} disabled={busy || !online}
                  aria-label={`Edit message ${index + 1} in a branch`} onClick={() => { setRemoving(null); setEditing(message.id); }}>Edit in branch</button>}
                {message.role === "assistant" && opened.messages[index - 1]?.role === "user" && <button type="button" className={styles.textLink}
                  disabled={busy || !online} onClick={() => void copyConversation("fork", opened.messages[index - 1].id)}>Regenerate in branch</button>}
                <button type="button" className={styles.deleteLink} aria-label={`Remove message ${index + 1}`} aria-expanded={removing === message.id}
                  disabled={busy || !online || pendingMessage}
                  onClick={() => { setEditing(null); setRemoving(removing === message.id ? null : message.id); }}>Remove</button>
              </>}
            </div>
            {message.role === "assistant" && (opened.state === "active" || message.feedback) &&
              <div className={`${library.actions} ${library.feedbackRow}`} role="group" aria-label={`Private feedback for message ${index + 1}`}>
                <span className={styles.eyebrow}>Private feedback</span>
                {(["helpful", "not-helpful"] as const).map((rating) => <button key={rating} type="button"
                  className={library.feedback} aria-pressed={message.feedback === rating}
                  disabled={opened.state !== "active" || busy || !online || pendingMessage}
                  onClick={() => void change({ replyFeedback: { messageId: message.id, rating: message.feedback === rating ? null : rating } })}>
                  {rating === "helpful" ? "Helpful" : "Not helpful"}</button>)}
              </div>}
            {opened.state === "active" && removing === message.id && <div className={styles.section} role="group" aria-label="Confirm message removal">
              <p>Remove this message from this chat? This can’t be undone. Existing copies in other chats or branches stay unchanged.</p>
              <div className={library.actions}>
                <button type="button" className={styles.danger} disabled={busy || !online || pendingMessage}
                  onClick={() => void change({ removeMessageId: message.id })}>Remove message</button>
                <button type="button" className={styles.secondary} disabled={busy} onClick={() => setRemoving(null)}>Cancel</button>
              </div>
            </div>}
            {editing === message.id && <form className={`${styles.form} ${library.composer}`} onSubmit={(event) => {
              event.preventDefault();
              const content = String(new FormData(event.currentTarget).get("edit")).trim().toWellFormed();
              if (content && !content.includes("\0")) void copyConversation("fork", opened.messages[index - 1]?.id, content);
            }}>
              <label>Edited message<textarea name="edit" defaultValue={message.content} required maxLength={64000} rows={3} /></label>
              <div className={library.actions}>
                <button type="submit" className={styles.primary} disabled={busy || !online}>Save to branch</button>
                <button type="button" className={styles.secondary} disabled={busy} onClick={() => setEditing(null)}>Cancel edit</button>
              </div>
            </form>}
          </li>)}
        </ol> : <p>This conversation is empty.</p>}
        {reply ? <div className={styles.section}>
          <p role="status">{reply.model || "Starting reply…"}</p>
          {reply.text && <p className={library.replyText}>{reply.text}</p>}
          <button type="button" className={styles.secondary} onClick={() => replyAbort.current?.abort()}>Stop reply</button>
        </div> : opened.state === "active" && opened.messages.at(-1)?.role === "user" && (selectedModel ? <div className={styles.section}>
          <label className={library.filter}>Reply model <select value={choice} onChange={(event) => setChoice(event.target.value)} disabled={busy}>
            {modelOptions.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
          </select></label>
          <p>Generating a reply shares the chosen chat context and relevant project context with {selectedModel.providers[0]}.
            {selectedModel.providers[1] ? ` If it fails before replying, Echo may send the same context to ${selectedModel.providers[1]}.` : " This selection won’t switch providers."}</p>
          {replyProject && <label><input type="checkbox" checked={Boolean(fileProjectId)} disabled={busy || !online}
            onChange={(event) => setFileLookup(event.target.checked ? { key: replyScope, projectId: replyProject.id } : null)} />
            {` Search files in ${replyProject.name} and share matching excerpts with the reply provider`}
          </label>}
          {selectedMemories.length > 0 && <div className={library.actions}>
            <span>{selectedMemories.length} saved {selectedMemories.length === 1 ? "memory" : "memories"} selected for this reply.</span>
            <button type="button" className={styles.textLink} disabled={busy} onClick={() => setMemories(null)}>Clear memory selection</button>
          </div>}
          <div><button type="button" className={styles.secondary}
            disabled={busy || !online || pendingMessage} onClick={() => void generateReply()}>Generate reply</button></div>
        </div> : <p>Account replies aren’t configured. Your message is still saved.</p>)}
      </> : <><h2>{creating ? "New account chat" : "Transcript"}</h2>{!loadFailed && (creating
        ? <p>Save your message to your Echo account, then ask Echo for a reply when online.</p>
        : openId ? <p role="status">{online ? "Loading the conversation…" : "This transcript hasn’t been opened yet. Reconnect to load it."}</p>
        : <p>Choose a conversation to see its messages.</p>)}</>}
      {(creating || opened?.state === "active") && <form key={opened?.id ?? "new"} className={`${styles.form} ${library.composer}`} onSubmit={saveMessage}>
        <label>Message<textarea ref={messageDraft} name="message" required maxLength={64000} rows={3} /></label>
        <VoiceControls target={messageDraft} reply={opened?.messages.findLast(({ role }) => role === "assistant")?.content} disabled={busy} />
        <button type="submit" className={styles.primary} disabled={busy || pendingMessage}>
          {online ? "Save message" : "Queue message"}
        </button>
      </form>}
    </section>
    <aside id="echo-context" className={`${styles.panel} ${library.contextPanel}`} aria-label="Chat context" hidden={!showContext}>
      <h2>Context</h2>
      {opened ? <>
        {replyProject && <p>Project: {replyProject.name}</p>}
        <ProjectLookupActivity key={opened.id} conversationId={opened.id} online={online} refresh={refresh} request={request} />
        {opened.state === "active" && <Memories key={`${opened.id}:${opened.replyProjectId ?? ""}`} conversationId={opened.id}
          latestUserMessage={opened.messages.findLast(({ role }) => role === "user")}
          online={online} disabled={busy} canSelect={Boolean(replyScope && selectedModel)} selected={selectedMemories}
          onSelect={(selected) => setMemories(selected.length ? { key: replyScope, selected } : null)} request={request} />}
        {opened.state === "active" && replyScope && lastMessage && selectedModel && <ReplyContext key={`${replyScope}:${opened.revision}`}
          messages={opened.messages} value={contextSelection} disabled={busy} online={online} model={selectedModel}
          summarize={() => request(`/${opened.id}`, { method: "POST", body: JSON.stringify({
            revision: opened.revision, messageId: lastMessage.id, replyId: crypto.randomUUID(), purpose: "summary",
            choice, providers: selectedModel.providers, excluded: contextSelection.excluded, recalled: contextSelection.recalled,
          }) }, "conversation-reply")}
          onChange={(selection) => setContext({ key: replyScope, selection })} />}
      </> : <p>Open a chat to review its memories, reply context and recent tool activity.</p>}
    </aside>
  </div>;
}
