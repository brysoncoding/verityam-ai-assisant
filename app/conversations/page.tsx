import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "../lib/auth";
import { accountModelOptions } from "../lib/account-models";
import styles from "../account/account.module.css";
import library from "./library.module.css";
import Library from "./Library";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Echo Conversations", robots: { index: false, follow: false } };

export default async function ConversationsPage() {
  const session = await auth?.api.getSession({ headers: await headers(), query: { disableRefresh: true } });
  if (!session) redirect("/account");

  return <main className={styles.screen}>
    <div className={`${styles.shell} ${library.workspaceShell}`}>
      <nav aria-label="Conversation navigation" className={styles.nav}>
        <Link href="/account">← Back to account</Link>
        <Link href="/">Open Echo <span aria-hidden="true">↗</span></Link>
      </nav>
      <Library key={session.user.id} accountId={session.user.id} modelOptions={accountModelOptions()} />
    </div>
  </main>;
}
