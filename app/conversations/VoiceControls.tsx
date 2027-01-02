"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import styles from "../account/account.module.css";
import library from "./library.module.css";

type Recognition = EventTarget & {
  processLocally: boolean; lang: string; interimResults: boolean; continuous: boolean;
  start(): void; stop(): void; abort(): void;
  onstart: (() => void) | null; onend: (() => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onresult: ((event: { results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }> }) => void) | null;
};
type Pack = "available" | "downloadable" | "downloading" | "unavailable";
type PackOptions = { langs: string[]; processLocally: true };
type RecognitionAPI = { new (): Recognition; available?(options: PackOptions): Promise<Pack>; install?(options: PackOptions): Promise<boolean> };
const retentionKey = "echo.dictationPreviewExpires";

export default function VoiceControls({ target, reply, disabled }: {
  target: RefObject<HTMLTextAreaElement | null>; reply?: string; disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [supportsDictation, setSupportsDictation] = useState(false);
  const [pack, setPack] = useState<Pack | null>(null);
  const [installing, setInstalling] = useState(false);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [voiceId, setVoiceId] = useState("");
  const [speed, setSpeed] = useState(1);
  const [capture, setCapture] = useState<"idle" | "starting" | "listening" | "stopping">("idle");
  const [speaking, setSpeaking] = useState(false);
  const [live, setLive] = useState("");
  const [transcript, setTranscript] = useState("");
  const [expires, setExpires] = useState(false);
  const [notice, setNotice] = useState("");
  const recognition = useRef<Recognition | null>(null);
  const playback = useRef<SpeechSynthesisUtterance | null>(null);
  const recognitionAPI = useRef<RecognitionAPI | null>(null);

  const stopPlayback = useCallback(() => {
    if (playback.current) {
      playback.current = null;
      window.speechSynthesis.cancel();
    }
    setSpeaking(false);
  }, []);

  const abortCapture = useCallback(() => {
    const active = recognition.current;
    recognition.current = null;
    active?.abort();
  }, []);

  const interrupt = useCallback(() => {
    abortCapture();
    setCapture("idle");
    setTranscript("");
    setLive("");
    stopPlayback();
  }, [abortCapture, stopPlayback]);

  useEffect(() => {
    const browser = window as Window & { SpeechRecognition?: RecognitionAPI; webkitSpeechRecognition?: RecognitionAPI };
    try { setExpires(localStorage.getItem(retentionKey) === "true"); } catch { /* Storage is optional. */ }
    recognitionAPI.current = browser.SpeechRecognition ?? browser.webkitSpeechRecognition ?? null;
    setSupportsDictation(Boolean(recognitionAPI.current && "processLocally" in recognitionAPI.current.prototype));
    const synth = window.speechSynthesis;
    const refresh = () => setVoices(synth?.getVoices().filter(({ localService }) => localService) ?? []);
    const form = target.current?.form;
    const onHidden = () => { if (document.hidden) interrupt(); };
    refresh();
    synth?.addEventListener("voiceschanged", refresh);
    document.addEventListener("visibilitychange", onHidden);
    form?.addEventListener("submit", interrupt);
    return () => {
      abortCapture();
      if (playback.current) { playback.current = null; synth?.cancel(); }
      synth?.removeEventListener("voiceschanged", refresh);
      document.removeEventListener("visibilitychange", onHidden);
      form?.removeEventListener("submit", interrupt);
    };
  }, [abortCapture, interrupt, target]);

  useEffect(() => {
    if (!open || !supportsDictation || pack !== null) return;
    let current = true;
    void recognitionAPI.current?.available?.({ langs: [navigator.language || "en-US"], processLocally: true })
      .then((status) => { if (current) setPack(status); }).catch(() => {});
    return () => { current = false; };
  }, [open, pack, supportsDictation]);

  useEffect(() => {
    if (!expires || capture !== "idle" || !transcript) return;
    const timer = window.setTimeout(() => {
      setTranscript("");
      setNotice("The unsaved transcript expired. Your message draft is unchanged.");
    }, 60_000);
    return () => window.clearTimeout(timer);
  }, [capture, expires, transcript]);

  async function installPack() {
    if (installing || !recognitionAPI.current?.install) return;
    setInstalling(true);
    setNotice("");
    try {
      const installed = await recognitionAPI.current.install({ langs: [navigator.language || "en-US"], processLocally: true });
      if (!installed) throw new Error("Language pack unavailable");
      setPack("available");
      setNotice("On-device dictation is ready. Start dictation when you want to use the microphone.");
    } catch { setNotice("The browser couldn’t install on-device dictation. You can still type."); }
    finally { setInstalling(false); }
  }

  function dictate() {
    if (disabled || !recognitionAPI.current || recognition.current) return;
    setNotice("");
    const input = new recognitionAPI.current();
    if (!("processLocally" in input)) { setNotice("On-device dictation isn’t available. You can still type."); return; }
    stopPlayback();
    input.processLocally = true;
    input.lang = navigator.language || "en-US";
    input.interimResults = true;
    input.continuous = false;
    recognition.current = input;
    setCapture("starting");
    setLive("");
    setTranscript("");
    input.onstart = () => { if (recognition.current === input) setCapture("listening"); };
    input.onresult = ({ results }) => {
      if (recognition.current !== input) return;
      const turns = Array.from(results);
      setTranscript(turns.filter(({ isFinal }) => isFinal).map((result) => result[0].transcript).join(" ").trim());
      setLive(turns.filter(({ isFinal }) => !isFinal).map((result) => result[0].transcript).join(" ").trim());
    };
    input.onend = () => {
      if (recognition.current !== input) return;
      recognition.current = null;
      setLive("");
      setCapture("idle");
    };
    input.onerror = ({ error }) => {
      if (recognition.current !== input) return;
      recognition.current = null;
      setLive("");
      setCapture("idle");
      if (error === "language-not-supported" && recognitionAPI.current?.install) setPack("downloadable");
      setNotice(error === "language-not-supported" ? "Install an on-device language pack to dictate, or keep typing."
        : error === "not-allowed" || error === "service-not-allowed" ? "Microphone access wasn’t granted. You can still type."
        : "Dictation ended without a usable recording. You can still type.");
    };
    try { input.start(); }
    catch { input.onerror({ error: "unavailable" }); }
  }

  function speak() {
    if (!reply || disabled || recognition.current || playback.current) return;
    const voice = voices.find(({ voiceURI }) => voiceURI === voiceId) ?? voices.find(({ lang }) => lang === navigator.language) ?? voices[0];
    if (!voice) return;
    setNotice("");
    const utterance = new SpeechSynthesisUtterance(reply);
    utterance.voice = voice;
    utterance.lang = voice.lang;
    utterance.rate = speed;
    const finish = () => { if (playback.current === utterance) { playback.current = null; setSpeaking(false); } };
    utterance.onend = finish;
    utterance.onerror = () => { if (playback.current === utterance) setNotice("Echo couldn’t play that reply on this device."); finish(); };
    playback.current = utterance;
    setSpeaking(true);
    try { window.speechSynthesis.speak(utterance); }
    catch { finish(); setNotice("Echo couldn’t play that reply on this device."); }
  }

  return <div className={styles.section}>
    <div><button type="button" className={styles.secondary} aria-expanded={open} onClick={() => {
      if (open) { interrupt(); setNotice(""); }
      setOpen(!open);
    }}>{open ? "Close voice controls" : "Voice controls"}</button></div>
    {open && <>
      <p>Voice runs on this device. Echo doesn’t store audio or send a transcript until you add it to the message and save it.</p>
      {supportsDictation && pack !== "unavailable" && <>
        <label className={library.filter}>Unsaved transcript <select name="transcriptRetention" value={expires ? "minute" : "panel"}
          disabled={capture !== "idle"} onChange={(event) => {
            const next = event.target.value === "minute";
            setExpires(next);
            try { localStorage.setItem(retentionKey, String(next)); } catch { /* Keep the choice for this visit. */ }
          }}>
          <option value="panel">Until controls close</option>
          <option value="minute">Clear after 1 minute</option>
        </select></label>
        <p>This setting stays in this browser. Closing the controls or leaving the chat always clears the preview.</p>
      </>}
      <div className={library.actions}>
        {supportsDictation && pack !== "unavailable" ? capture === "idle" ? (pack === "downloadable" || pack === "downloading") && recognitionAPI.current?.install
          ? <button type="button" className={styles.secondary} disabled={disabled || installing} onClick={() => void installPack()}>{installing ? "Installing dictation…" : "Download on-device dictation"}</button>
          : <button type="button" className={styles.secondary} disabled={disabled} onClick={dictate}>Start dictation</button>
          : <button type="button" className={styles.secondary} disabled={capture === "stopping"} onClick={() => {
            if (!recognition.current) return;
            if (capture === "starting") {
              abortCapture(); setCapture("idle");
            } else { setCapture("stopping"); recognition.current.stop(); }
          }}>Stop dictation</button> : <p>On-device dictation isn’t available here. You can still type.</p>}
      </div>
      {capture !== "idle" && <p role="status">{capture === "listening" ? "Listening…" : capture === "starting" ? "Starting microphone…" : "Finishing dictation…"}</p>}
      {(transcript || live) && <p className={library.replyText} aria-label="Dictation preview">{[transcript, live].filter(Boolean).join(" ")}</p>}
      {transcript && capture === "idle" && <div className={library.actions}>
        <button type="button" className={styles.secondary} disabled={disabled} onClick={() => {
          const message = target.current;
          if (!message) return;
          const text = [message.value.trimEnd(), transcript].filter(Boolean).join(" ");
          if (text.length > message.maxLength) { setNotice("The draft is too long to add this transcript. Shorten it and try again."); return; }
          message.value = text;
          message.focus();
          setTranscript("");
        }}>Add transcript to draft</button>
        <button type="button" className={styles.textLink} onClick={() => setTranscript("")}>Discard transcript</button>
      </div>}
      {reply && (voices.length ? <>
        <label className={library.filter}>Playback voice <select value={voiceId} onChange={(event) => setVoiceId(event.target.value)} disabled={speaking}>
          <option value="">Device default</option>{voices.map(({ voiceURI, name, lang }) => <option key={voiceURI} value={voiceURI}>{name} ({lang})</option>)}
        </select></label>
        <label className={library.filter}>Playback speed <select value={speed} onChange={(event) => setSpeed(Number(event.target.value))} disabled={speaking}>
          {[.75, 1, 1.25, 1.5].map((rate) => <option key={rate} value={rate}>{rate}×</option>)}
        </select></label>
        <div>{speaking ? <button type="button" className={styles.secondary} onClick={stopPlayback}>Stop speaking</button>
          : <button type="button" className={styles.secondary} disabled={disabled || capture !== "idle"} onClick={speak}>Read last reply aloud</button>}</div>
        {speaking && <p role="status">Reading the reply aloud…</p>}
      </> : <p>No on-device playback voices are available.</p>)}
      {notice && <p role="status">{notice}</p>}
    </>}
  </div>;
}
