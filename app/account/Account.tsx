"use client";

import Link from "next/link";
import { createAuthClient } from "better-auth/react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import ReplyStyleSettings from "./ReplyStyleSettings";
import styles from "./account.module.css";

const client = createAuthClient();
type Session = typeof client.$Infer.Session;
type Device = NonNullable<Awaited<ReturnType<typeof client.listSessions>>["data"]>[number];
type AccountError = { status?: number; code?: string };
type Mode = "sign-in" | "register" | "recover" | "reset";

const forms = {
  "sign-in": ["Sign in", "Use your Echo account to manage your profile and devices."],
  register: ["Create an account", "Verify your email address to start using your account."],
  recover: ["Reset your password", "We’ll send a reset link if an account can be recovered with your email address."],
  reset: ["Choose a new password", "Saving a new password signs out all other sessions."],
};

const notices = {
  verified: "Email verified. You can now sign in.",
  "password-reset": "Password updated. Sign in with your new password.",
  deleted: "Your Echo account was deleted. Chats and memories on this device were not changed.",
  "reset-invalid": "That reset link is invalid or expired. Request a new one below.",
  "link-error": "Echo couldn’t complete that sign-in or verification link. Try again or request a fresh link.",
};

function errorMessage(error: AccountError, fallback: string) {
  if (error.status === 429) return "Too many attempts. Wait a moment, then try again.";
  if (error.status === 401 || error.code === "SESSION_NOT_FRESH") return "Sign out and sign in again to continue.";
  return fallback;
}

export default function Account({ emailEnabled, googleEnabled, flow, initialNotice }: {
  emailEnabled: boolean;
  googleEnabled: boolean;
  flow?: { kind: "reset" | "delete"; token: string };
  initialNotice?: keyof typeof notices;
}) {
  const session = client.useSession();
  const [mode, setMode] = useState<Mode>(() => emailEnabled && flow?.kind === "reset" ? "reset"
    : emailEnabled && initialNotice === "reset-invalid" ? "recover" : "sign-in");
  const [email, setEmail] = useState("");
  const [pending, setPending] = useState(false);
  const [unverified, setUnverified] = useState(false);
  const linkFailed = initialNotice === "link-error" || initialNotice === "reset-invalid";
  const [notice, setNotice] = useState(initialNotice && !linkFailed ? notices[initialNotice] : "");
  const [error, setError] = useState(linkFailed ? notices[initialNotice] : "");
  const heading = useRef<HTMLHeadingElement>(null);
  const focusForm = useRef(false);

  useEffect(() => {
    if (focusForm.current) heading.current?.focus({ preventScroll: true });
    focusForm.current = false;
  }, [mode]);

  function choose(next: Mode) {
    focusForm.current = true;
    setMode(next);
    setNotice("");
    setError("");
    setUnverified(false);
  }

  async function run(action: () => Promise<{ error: AccountError | null }>, fallback: string, success?: () => void) {
    if (pending) return;
    setPending(true);
    setNotice("");
    setError("");
    try {
      const { error: failure } = await action();
      if (!failure) success?.();
      else if (mode === "sign-in" && failure.code === "EMAIL_NOT_VERIFIED") {
        setUnverified(true);
        setError("Verify your email address before signing in.");
      } else if (mode === "sign-in" && failure.code === "INVALID_EMAIL_OR_PASSWORD") {
        setError("The email or password is incorrect.");
      } else setError(errorMessage(failure, fallback));
    } catch {
      setError("Echo couldn’t reach the account service. Try again.");
    } finally {
      setPending(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const address = String(values.get("email") ?? "").trim();
    const password = String(values.get("password") ?? "");
    setEmail(address);
    setUnverified(false);

    if (mode === "register") {
      const name = String(values.get("name") ?? "").trim();
      if (!name) { setError("Enter your name."); return; }
      void run(() => client.signUp.email({ email: address, password, name, callbackURL: "/account?notice=verified" }),
        "Echo couldn’t create the account. Check your details and try again.", () => {
          choose("sign-in");
          setNotice("Check your inbox for a verification link. If you already have an account, you can sign in below.");
        });
    } else if (mode === "recover") {
      void run(() => client.requestPasswordReset({ email: address, redirectTo: "/account?view=reset" }),
        "Echo couldn’t request a reset link. Try again.", () => {
          choose("sign-in");
          setNotice("If an account can be recovered with that address, a reset link is on its way.");
        });
    } else if (mode === "reset" && flow?.kind === "reset") {
      if (password !== values.get("confirmPassword")) { setError("The passwords don’t match."); return; }
      void run(() => client.resetPassword({ newPassword: password, token: flow.token }),
        "Echo couldn’t reset your password. If the link has expired, request a new one.",
        () => window.location.replace("/account?notice=password-reset"));
    } else {
      void run(() => client.signIn.email({ email: address, password }), "The email or password is incorrect.");
    }
  }

  if (session.isPending || session.error) {
    return <section className={styles.panel} aria-labelledby="account-loading">
      <span className={styles.eyebrow}>Echo account</span>
      <h2 id="account-loading">{session.error ? "Couldn’t load your account" : "Checking your session"}</h2>
      {session.error ? <><p>Try again or return to chat.</p><button className={styles.secondary} onClick={() => void session.refetch()}>Try again</button></>
        : <p role="status">Loading account details…</p>}
    </section>;
  }

  if (session.data && mode !== "reset") {
    if (flow?.kind === "delete" && emailEnabled) {
      return <section className={styles.panel} aria-labelledby="confirm-deletion">
        <span className={styles.eyebrow}>Account data</span>
        <h2 id="confirm-deletion">Delete your account?</h2>
        <p>This permanently deletes the account for <strong>{session.data.user.email}</strong> and signs out its devices. It doesn’t delete chats or memories saved on this device.</p>
        {error && <p role="alert" className={styles.error}>{error}</p>}
        <button className={styles.danger} type="button" disabled={pending} onClick={() => void run(
          () => client.deleteUser({ token: flow.token }), "This link couldn’t confirm deletion. Check that you’re signed in to the matching account, or request a new link.",
          () => window.location.replace("/account?notice=deleted"))}>{pending ? "Working…" : "Permanently delete account"}</button>
        <Link className={styles.textLink} href="/account">Cancel</Link>
      </section>;
    }
    return <AccountDetails key={session.data.session.id} session={session.data} canDelete={emailEnabled} />;
  }

  const [title, description] = forms[mode];
  const newPassword = mode === "register" || mode === "reset";
  return <section className={styles.panel} aria-labelledby="account-action">
    <span className={styles.eyebrow}>Echo account</span>
    <h2 id="account-action" ref={heading} tabIndex={-1}>{emailEnabled || googleEnabled ? title : "Sign-in is unavailable"}</h2>
    <p>{!emailEnabled && !googleEnabled ? "This Echo instance has no sign-in methods configured. You can still use chat."
      : flow?.kind === "delete" && mode === "sign-in" ? "Sign in to the account you requested to delete. If you use Google, reopen the email link after signing in."
      : description}</p>
    {notice && <p className={styles.notice} role="status">{notice}</p>}
    {error && <p className={styles.error} role="alert">{error}</p>}
    {emailEnabled && <form key={mode} className={styles.form} aria-label={title} method="post" onSubmit={submit}>
      {mode === "register" && <label>Name<input name="name" autoComplete="name" required maxLength={100} /></label>}
      {mode !== "reset" && <label>Email<input name="email" type="email" autoComplete="email" defaultValue={email} required /></label>}
      {mode !== "recover" && <label>{mode === "reset" ? "New password" : "Password"}
        <input name="password" type="password" autoComplete={newPassword ? "new-password" : "current-password"}
          required minLength={newPassword ? 15 : undefined} maxLength={128} aria-describedby={newPassword ? "password-hint" : undefined} />
        {newPassword && <small id="password-hint">Use at least 15 characters.</small>}
      </label>}
      {mode === "reset" && <label>Confirm new password<input name="confirmPassword" type="password" autoComplete="new-password" required maxLength={128} /></label>}
      <button className={styles.primary} type="submit" disabled={pending}>{pending ? "Working…" : mode === "recover" ? "Send reset link" : mode === "reset" ? "Save password" : title}</button>
    </form>}
    {mode === "sign-in" && googleEnabled && <button type="button" className={styles.secondary} disabled={pending}
      onClick={() => void run(() => client.signIn.social({ provider: "google", callbackURL: "/account", errorCallbackURL: "/account" }), "Google sign-in couldn’t start. Try again.")}>
      Continue with Google
    </button>}
    {emailEnabled && <div className={styles.accountLinks}>
      {mode === "sign-in" ? <>
        <button type="button" disabled={pending} onClick={() => choose("register")}>Create an account</button>
        <button type="button" disabled={pending} onClick={() => choose("recover")}>Forgot password?</button>
        {unverified && <button type="button" disabled={pending} onClick={() => void run(
          () => client.sendVerificationEmail({ email, callbackURL: "/account?notice=verified" }), "Echo couldn’t request another verification email.",
          () => setNotice("Check your inbox for a new verification link."))}>Resend verification email</button>}
      </> : mode === "reset" ? <Link className={styles.textLink} href="/account">{session.data ? "Back to account" : "Back to sign in"}</Link>
        : <button type="button" disabled={pending} onClick={() => choose("sign-in")}>Back to sign in</button>}
    </div>}
  </section>;
}

function AccountDetails({ session, canDelete }: { session: Session; canDelete: boolean }) {
  const [devices, setDevices] = useState<Device[] | null>(null);
  const [deviceError, setDeviceError] = useState("");
  const [retry, setRetry] = useState(0);
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState<{ text: string; error?: boolean }>();

  useEffect(() => {
    let cancelled = false;
    client.listSessions().then(({ data, error }) => {
      if (cancelled) return;
      if (error) setDeviceError(errorMessage(error, "Echo couldn’t load your devices."));
      else setDevices(data ?? []);
    }).catch(() => { if (!cancelled) setDeviceError("Echo couldn’t load your devices."); });
    return () => { cancelled = true; };
  }, [session.session.id, retry]);

  async function perform(action: () => Promise<{ error: AccountError | null }>, fallback: string, success: () => void) {
    if (pending) return;
    setPending(true);
    setStatus(undefined);
    try {
      const { error } = await action();
      if (error) setStatus({ text: errorMessage(error, fallback), error: true });
      else success();
    } catch {
      setStatus({ text: fallback, error: true });
    } finally {
      setPending(false);
    }
  }

  return <section className={styles.panel} aria-labelledby="account-profile">
    <div className={styles.profile}>
      <div><span className={styles.eyebrow}>Signed in</span><h2 id="account-profile">{session.user.name}</h2><p>{session.user.email}</p></div>
      <button className={styles.secondary} type="button" disabled={pending} onClick={() => void perform(
        () => client.signOut(), "Echo couldn’t sign you out.", () => window.location.replace("/account"))}>Sign out</button>
    </div>
    {status && <p className={status.error ? styles.error : styles.notice} role={status.error ? "alert" : "status"}>{status.text}</p>}
    <section className={styles.section} aria-labelledby="account-devices">
      <h3 id="account-devices">Devices</h3>
      <p>See active sessions and sign out browsers you no longer use.</p>
      {deviceError ? <div className={styles.deviceRow}><p role="alert">{deviceError}</p><button className={styles.secondary} onClick={() => { setDeviceError(""); setRetry(retry + 1); }}>Retry</button></div>
        : !devices ? <p role="status">Loading devices…</p>
        : devices.length === 0 ? <p>No active sessions found.</p>
        : <ul className={styles.devices}>{[...devices].sort((a, b) => Number(b.id === session.session.id) - Number(a.id === session.session.id)).map((device) => {
          const current = device.id === session.session.id;
          return <li className={styles.deviceRow} key={device.id}>
            <div><strong>{current ? "This browser" : "Other browser"}</strong>
              <p>Signed in {new Date(device.createdAt).toLocaleString()}</p></div>
            {current ? <span className={styles.active}>Current</span>
              : <button className={styles.secondary} type="button" disabled={pending} onClick={() => void perform(
                () => client.revokeSession({ token: device.token }), "Echo couldn’t sign out that device.", () => {
                  setDevices((current) => current?.filter(({ id }) => id !== device.id) ?? []);
                  setStatus({ text: "Device signed out." });
                })}>Sign out device</button>}
          </li>;
        })}</ul>}
    </section>
    <ReplyStyleSettings key={session.user.id} accountId={session.user.id} />
    <section className={styles.section} aria-labelledby="account-data">
      <h3 id="account-data">Account data</h3>
      <p>Open your account conversations or copy selected chats from this browser. The library export includes your profile, reply style, account chats, branches, projects and saved memories. Download project files separately.</p>
      <Link className={styles.secondary} href="/conversations">Open conversations</Link>
      <a className={styles.secondary} href="/api/account/export" download>Download profile</a>
      <a className={styles.secondary} href="/api/account/export?include=library" download>Download library</a>
      {canDelete && <button type="button" className={styles.deleteLink} disabled={pending} onClick={() => void perform(
        () => client.deleteUser(), "Echo couldn’t request account deletion.",
        () => setStatus({ text: "Check your email. Your account won’t be deleted unless you confirm." }))}>Email me a deletion link</button>}
    </section>
  </section>;
}
