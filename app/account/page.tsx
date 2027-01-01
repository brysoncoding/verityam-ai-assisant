import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { auth } from "../lib/auth";
import Account from "./Account";
import styles from "./account.module.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Echo Account", robots: { index: false, follow: false } };

type AccountQuery = { view?: string; token?: string; notice?: string; error?: string };

export default async function AccountPage({ searchParams }: { searchParams: Promise<AccountQuery> }) {
  const query = await searchParams;
  const flow = !query.error && typeof query.token === "string" && query.token
    && (query.view === "reset" || query.view === "delete")
    ? { kind: query.view, token: query.token } as const : undefined;
  const notice = query.view === "reset" && !flow ? "reset-invalid"
    : query.error || (query.view === "delete" && !flow) ? "link-error"
    : query.notice === "verified" || query.notice === "password-reset" || query.notice === "deleted" ? query.notice : undefined;

  return (
    <main className={styles.screen}>
      <div className={styles.shell}>
        <nav aria-label="Account navigation" className={styles.nav}>
          <Link href="/#settings">← Back to Settings</Link>
          <Link href="/">Open Echo <span aria-hidden="true">↗</span></Link>
        </nav>
        <div className={styles.workspace}>
          <header className={styles.intro}>
            <Image src="/echo-icon.svg" alt="" width={56} height={56} className={styles.logo} />
            <span className={styles.eyebrow}>Echo Assistant / Account</span>
            <h1>Your Echo<br className={styles.desktopBreak} /> account.</h1>
            <p>Manage how you sign in, where you’re signed in, and what Echo stores about your account.</p>
            <aside className={styles.localNote}><span aria-hidden="true">◈</span><p><strong>You can chat without an account.</strong> Signing in doesn’t upload your existing conversations or memories.</p></aside>
          </header>
          {auth ? <Account key={flow?.kind ?? notice ?? "account"} emailEnabled={Boolean(auth.options.emailAndPassword?.enabled)}
            googleEnabled={Boolean(auth.options.socialProviders?.google)} flow={flow} initialNotice={notice} />
            : <section className={styles.panel} aria-labelledby="account-unavailable">
              <span className={styles.eyebrow}>Account availability</span>
              <h2 id="account-unavailable">Accounts aren’t enabled here</h2>
              <p>You can keep using Echo on this device without signing in.</p>
              <Link href="/" className={styles.primary}>Back to chat</Link>
            </section>}
        </div>
      </div>
    </main>
  );
}
