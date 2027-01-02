# Echo development progress

Start here when resuming. Requirements live in [MASTER_SPEC.md](MASTER_SPEC.md), and the ordered stage gates live in [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md).

- [x] Audit the Git baseline and inspect publicly reachable infrastructure.
- [x] Establish repository docs and a pre-platform checkpoint.
- [x] Establish and verify the PostgreSQL foundation for accounts.
- [ ] Complete unified accounts and authentication. API and browser UI verified locally; staged SMTP and live Google OAuth verification remain.
- [x] Verify the phase 5 conversation, branch, project and sync gate locally. Production storage and file jobs, cold offline access and richer message attachments remain outside this local checkpoint.
- [ ] Complete AI routing, memory, scoped tools and voice. Local model and voice checks and live Wikipedia research pass. Live model credentials, physical voice acceptance, and broader coding, desktop and connected productivity tools remain.
- [x] Verify the phase 7 responsive web workspace. Native window controls depend on the desktop shell.
- [ ] Build the Tauri shell and verify the Electron replacement.
- [ ] Build and verify Quick Echo and Omarchy integrations.
- [ ] Add mascot, themes and onboarding.
- [ ] Set up and recover a separate Pelican deployment.
- [ ] Prepare signed packages, channels and download page.
- [ ] Complete cross-platform testing and launch preparation.

## 2027-01-01 · Audit and checkpoint

Reviewed `origin/main` at `80045c5` and the Electron files/workflow in `origin/codex/linux-downloads`. The local `echo/checkpoint-pre-platform` points at the untouched base; development is on `echo/platform-foundation`. The initial documentation and updated project context record the approved direction and current architecture.

Vercel's home, download, manifest and Google status endpoints responded with HTTP 200; the status response says Google is disabled. The Worker root returned HTTP 404 with its service name. GitHub's public releases list was empty. Local dependency installation and the baseline production build succeeded. `npm run lint` fails at baseline because the script calls `next lint`, which the installed Next.js version no longer provides.

Still needed for infrastructure acceptance: Worker source or read access to bindings/config, provider credentials in a non-production environment, and access to an Omarchy machine for desktop acceptance. No production credentials, deploys or infrastructure changes were used.

## 2027-01-01 · PostgreSQL and account API

Added an opt-in Better Auth server configuration (`app/lib/auth.ts`), route handlers (`app/api/auth/[...all]` and `app/api/account/export`), a versioned account schema (`migrations/`), a dependency lockfile and local setup instructions. The database stores account identities, sessions, verification and rate limits. Email verification, recovery and deletion use SMTP. Google sign-in requests identity scopes only and does not enable the legacy Google tools. Export currently contains the account profile; conversations and memory still live in the browser.

Production build passed. On disposable PostgreSQL 17, the migration applied once and skipped on rerun; a dump restored to a fresh database with matching profile, account, session and migration counts. Against the built Next.js app with a local SMTP sink, two test accounts verified email, signed in, stayed isolated, revoked sessions, reset passwords, exported a profile and confirmed deletion. HTTP checks confirmed reset rate limiting and Google authorization URL scopes. Without database configuration, the current PWA and existing routes passed smoke checks, and account endpoints returned 503. No real email was sent and no production data or infrastructure changed.

## 2027-01-01 · Account screens

Added the Account entry in Settings and the `/account` screens for registration, email and Google sign-in, verification, password reset, active browsers, profile export and account deletion. Accounts stay optional and do not upload local chat or memory. Account deletion email now opens a confirmation page; the old delete-by-link API callback is disabled. Clicking the link or Cancel does not delete data; only submitting the confirmation while signed in does.

Production build passed. Chromium checks against PostgreSQL and the local SMTP sink covered signup, unverified sign-in, verification, two browser sessions, device revocation, profile export, password mismatch and reset, both cancellation paths, deletion and preservation of browser-local memory. Desktop and 390 px Chromium views were inspected, including unconfigured accounts. HTTP checks verified identity-only Google authorization URL, no referrers or caching on the account page, and HTTP 404 on the old deletion callback.

## 2027-01-01 · Private sign-in staging

Ran the production build from `8b906fa` behind a private Amp HTTPS portal with a disposable PostgreSQL 17 database and a local SMTP sink. Only the web app has a portal. The test mailbox is accessible over a local Unix socket. The database migration applied and skipped on rerun.

Chromium at the staging origin verified that unconfirmed accounts could not sign in, the captured verification link returned to `/account` without its token, and verified sign-in set a Secure, HttpOnly, SameSite=Lax session cookie for the staging host. The session survived a reload and granted the correct profile export; signing out made the export return HTTP 401 again. This temporary environment stays with the orb and holds only disposable data. No production changes or external email delivery took place.

Live Google OAuth and SMTP delivery still need a staging-only identity client, mail provider, and approved test inbox. This blocks those external checks, not local conversation work.

## 2027-01-01 · Conversation API foundation

Added an account-owned PostgreSQL conversation API for listing, literal text search, rename, pinning, saving, archiving, recoverable deletion, and JSON and Markdown exports. Client-generated conversation IDs deduplicate create and import retries. Appends require a matching revision and a write ID; retrying the last accepted write does not append it again. Existing browser chat still makes no conversation API calls.

The production build passed. Both migrations applied on disposable PostgreSQL and skipped on rerun. The HTTP integration test used two independently verified accounts, concurrent mutations, a stale revision and a duplicate message to check isolation, write conflicts and replay. It also checked search, exports and restore. A dump restored to a separate database, where deleting test account rows cascaded to their conversations.

## 2027-01-01 · Explicit browser-history import

Signed-in users can open the conversation library from Account, choose which chats to copy, and browse, search, rename, pin, save, archive, export or recover account chats. Import leaves the source chats and memories in the browser. The browser saves stable IDs for pre-library chats before replacing their legacy storage keys, so retries do not create copies or lose the source history. The import requests also check that the session still belongs to the account that opened the library.

The production build and two-account API test passed. Chromium verified the sign-in gate, no upload on opening the library or picker, import of just one selected chat, preservation of local chats and memory, repeated import without duplication, and trash and restore. Inspected the desktop empty and selected states and the narrow picker.

## 2027-01-01 · Conversation fork API

Forks copy a prefix of the requested conversation revision and keep the original transcript intact. Branches retain their root and immediate source, so nested forks stay under the same conversation rather than appearing as unrelated chats. Promotion copies a branch into an independent conversation. The explicit snapshot avoids replaying edits against an evolving source.

The additive migration applied and skipped on rerun. The production build and two-account HTTP test passed, including wrong-account access, stale revisions, invalid fork points, repeated fork and promotion requests, nested lineage, and unchanged source messages.

## 2027-01-01 · Branch navigation

The conversation library can branch from a message, switch between the original and nested copies, and promote a branch to its own library entry. Chromium confirmed that the original kept both messages while the branch contained only the chosen prefix, and that nested copies stayed under the original until promoted.

## 2027-01-01 · Project scope API

Added owner-scoped project records with search, editable names, descriptions, colors, icons and instructions. A root conversation may belong to one project in the same account. Branches cannot pick an unrelated project, and promotion starts unassigned. The API does not send project instructions to a model yet.

The project migration applied and skipped on rerun. The production build and two-account HTTP test passed, including cross-account project reads and writes, stale project edits, rejected foreign project IDs, project filters and detaching a conversation. Project index responses omit instructions.

## 2027-01-01 · Project library

Added project creation and editing to the account library, project assignment on root chats, and a project filter. Chromium verified project creation, saved instructions, editing, assignment and filtering. The desktop and narrow layouts were inspected.

## 2027-01-01 · Private project files

Project owners can upload, preview, download and remove UTF-8 text files. PostgreSQL reserves a private object key before the upload, so retries with identical bytes reuse the record and abandoned uploads can be cleaned up. Removal and account deletion enqueue object cleanup in the same database transaction. Files aren’t used as model context yet.

The production build and repeat migration check passed. Disposable PostgreSQL and Moto verified size and format limits, same-account project boundaries, concurrent upload replay, exact download bytes, deletion and cleanup of abandoned uploads without touching live files. Chromium verified preview and confirmed removal; desktop and narrow layouts were inspected. A real private bucket, scheduled cleanup and backup/restore verification remain for staging.

## 2027-01-01 · Conversation write receipts

Each accepted conversation change records its write ID and payload fingerprint in the same transaction. A retry still succeeds if a later write has already advanced the conversation. Reusing that ID for different content returns a conflict. The old server returned 409 for the delayed retry; the new migration, production build and two-account suite passed with the same input.

## 2027-01-01 · Offline message sync

Account chats can start or append a message without a connection. The browser keeps one pending message per existing chat in IndexedDB under its account ID and checks that the server session still matches before sending. The original write stays queued through transient failures. Conflicts preserve the text and let the user copy it or save it to a new chat without overwriting the other device’s changes. Transcripts already opened in the tab remain readable offline; a cold offline load and offline project or metadata edits are not supported.

The production build passed. Chromium disconnected and reconnected with a queued message, confirmed a single server append, then recovered a second queued message into a new chat after another session changed the original. Inspected the desktop and narrow conflict states.

## 2027-01-01 · Text replies and branch edits

Account replies stream through a separate, tool-free model path. Only an explicit request sends recent turns and the current project’s instructions. The server saves completed replies only if the original chat revision still matches. Editing and regeneration open a fork and leave the original transcript intact. The reply action never calls Gmail, Calendar or the legacy chat endpoint.

The production build and HTTP suite passed with a loopback Groq-compatible fixture. The suite checked concurrent account scope, project instructions inherited by branches, duplicate replies, cancellation and provider failure. Chromium verified edit and regeneration forks, the model label, saved replies and stopping. Live model verification still needs an approved staging credential.

## 2027-01-01 · Searchable project sources

A maintenance worker now indexes uploaded text in PostgreSQL. File search matches names and indexed contents. Explicit reply requests can use up to three matching excerpts from the conversation’s own project, including inherited branch context. Replies record which files were supplied, and transcript links use the existing permission-checked download route. User-supplied conversation imports and appends cannot add source metadata.

The migration and repeat run passed. Two project files with the same search term returned distinct results, and the local provider received only its project’s excerpt. A fork preserved the source reference. Chromium verified search matches, no matches, text preview, removal and the source link, including the narrow file layout. Production file workers and live provider testing remain unconfigured.

## 2027-01-01 · Account library export

The Account screen offers a profile download and a versioned library JSON download. The library export reads a consistent snapshot of the signed-in user’s profile, chats, branches and project records. Project file bytes and browser-only history stay outside the export.

The production build and two-account HTTP suite passed, including export isolation and branch contents. Chromium downloaded and parsed the JSON through the signed-in screen and verified the narrow layout.

## 2027-01-01 · Account model routing

Account replies offer Auto for everyday, coding and reasoning tasks, plus manual choices for configured models. Auto uses a smaller model for everyday replies and can try one disclosed alternate provider if a retryable failure occurs before any text. The server rejects a stale provider list, and saves the provider and model that produced the reply with the transcript. Manual selection never switches providers.

The production build and two-provider HTTP fixture suite passed. It checked context scope, fallback, partial output, cancellation and attribution through forks. Chromium verified the disclosure and manual failure on a narrow layout, then switched to Auto and saw the fallback and saved provider label. No live providers received chat data.

## 2027-01-01 · Explicit scoped memory

In an active account chat, people can save, edit and forget personal, chat or project memories. An unopened or unselected memory never enters a provider request. Up to four exact memory revisions can be shared for one reply. Chat memories stay on the exact transcript; project memories follow the root’s project into branches. Saved memories are included in the account library download.

The production build and repeat migration check passed. The two-account HTTP suite verified scope isolation, revision conflicts, forgetting, export isolation and selected memory delivery to a local provider. Chromium verified remembering, editing, selecting for one reply and forgetting without changing the transcript, including the narrow confirmation state.

## 2027-01-01 · Reply context review

Before generating, people can see which chat turns Echo will send, exclude an earlier turn, or recall older turns within the same text budget. A task note goes only with the current reply request. Echo keeps the saved transcript intact.

The production build and full account HTTP suite passed. The local provider saw the exact 24-turn selection in transcript order, including an explicitly recalled oldest turn and no excluded turn. Chromium exercised the same selection and note, then confirmed the saved transcript still contained the excluded turn and did not contain the task note.

## 2027-01-01 · Project file tool permission

Project file search starts off for each reply. A person can authorize it for the named project; the server rejects a project the current root doesn’t belong to. Tool activity records the scoped search and the number of matches, even when no excerpts matched. It stores no query text or excerpts. Existing reply source links still identify files shared with the model.

The production build, repeat migration, and HTTP suite passed, including lookup isolation, the exact source excerpt, activity access and metadata. Chromium verified opt-in, a zero-match activity entry at narrow width, and no activity when a separate chat left lookup off. Legacy Gmail, Calendar and shell tools remain unavailable to account replies.

## 2027-01-01 · On-device voice controls

The account composer offers optional on-device dictation and reads saved replies aloud with local voices. Installing a language pack and starting dictation are separate actions. The visible interim and final transcript stays out of the draft until accepted, and Echo never uploads or stores audio. Starting dictation stops playback; closing the controls, hiding the tab or leaving the chat aborts listening.

The production build and HTTP suite passed. Chromium with simulated speech services verified explicit activation, local processing, draft insertion, playback settings, interruption, cancellation and permission denial. Native Chromium reported a downloadable language pack and no local playback voices; typing and saving still worked. Real microphone and speaker acceptance remains unverified.

Generated summaries, automatic memory, hands-free voice and additional tools still need separate controls and verification.

## 2027-01-01 · Responsive account workspace

The signed-in workspace has a collapsible library and context panel around the central chat. The header keeps the chat title and both panel controls together. At narrow widths the library, transcript and context stack in keyboard order; hiding a panel preserves its state.

The production build passed. Chromium verified the empty workspace, three-column chat, focused chat, narrow project and rename forms, branch navigation, offline transcript and queue action, and keyboard panel collapse. The temporary staging portal still serves the earlier account checkpoint.

## 2027-01-02 · Account and transcript follow-up

The private HTTPS sign-in check passed again with the staging mail sink: unverified accounts could not sign in, verified sessions survived reload, and sign-out revoked export access. Real SMTP delivery and Google’s callback remain unverified without staging credentials.

Account transcripts now offer exact-text copy and confirmed message removal. A removal changes only the selected transcript and uses the same revision and write receipt as other conversation changes. Existing branches keep their snapshots. The production build and two-account HTTP suite passed, including stale and foreign writes, missing message IDs, replay and branch isolation. Chromium verified clipboard text, cancellation, removal and reload, including the narrow confirmation layout.

Saved Echo replies render Markdown and highlight fenced code, with separate controls to copy a block or the original reply. The transcript ignores raw HTML and shows image labels without loading their URLs. User messages and partial streams remain plain text. The production build passed, and Chromium verified the rendered structure at narrow width, no image request and exact code clipboard text.

## 2027-01-02 · Reviewed reply summaries

The context panel can summarize the included messages on request. The disclosed first provider receives only the reviewed transcript selection, without saved memories, files, project instructions or the task note. The summary is a preview. People can refresh it, or copy it into the editable task note for one reply without changing the saved chat.

The production build and two-account HTTP suite passed. The local provider saw the exact selection and order, and the server rejected a stale revision, a foreign account and an attempt to attach a task note to the summary request. Chromium verified the disclosure, review and refresh, and confirmed the summary reached the reply provider only after it was added to the task note.

## 2027-01-02 · Workspace loading and recovery

A failed transcript load now shows a retry action instead of staying on “Loading.” A transient failure while refreshing keeps the last opened transcript and unsent draft. Echo still closes the transcript when the server denies access or can no longer find it.

Chromium reproduced the stuck loading state on the previous build. The new production build passed, and Chromium verified loading, retry, refresh failure and draft preservation, alongside the existing empty, branch, offline and keyboard workspace checks. Native controls remain in the desktop phase.

## 2027-01-02 · Account reply style

People can save their preferred humor, energy, formality and detail in Account settings. Echo sends only the selected style directives with account replies. The default adds no directive, and previews of reviewed summaries use their own instructions. The library export includes the saved preferences.

The production build, repeat migration and two-account HTTP suite passed. Chromium confirmed that saved choices survive reload and reach the local provider, while resetting without saving leaves them unchanged. Both narrow form states were inspected.

## 2027-01-02 · Private reply feedback

Account owners can rate an Echo message Helpful or Not helpful and clear a rating by selecting it again. Ratings stay on the original transcript and in its JSON exports. Echo does not send them to model providers or copy them into new branches.

The production build and two-account HTTP suite passed, including rejection of foreign, stale and user-message ratings, safe replay, and branch isolation. Chromium verified both ratings, reload persistence and clearing at narrow width.

## 2027-01-02 · Memory sharing control

A saved memory can be marked “Keep out of model replies” when creating or editing it. Its owner can still inspect, edit, delete or export it. The server rejects selection of a protected memory before contacting a provider, even if the request uses its exact current revision and the chat has the right scope. The setting does not remove the same text from a transcript or undo previous replies.

The production build, repeat migration and two-account/provider suite passed. The fixture exercised a protected memory from the branch’s own project to distinguish access to the memory record from permission to share it. A shareable memory from that project still reached the provider on explicit request. Chromium verified that a protected memory cannot be selected until its owner changes the setting, including the narrow layout.

## 2027-01-02 · Review-only memory suggestions

Suggest memories starts off. When enabled, the browser can recognize a narrow set of explicit preferences for reply format, units and time formats in the latest user message. Suggestions can fill an empty, editable draft. Echo saves the note only after Remember and still requires separate selection to share a saved memory with a model. The account stores and exports the toggle, not unsaved suggestions.

The production build, repeat migration and two-account HTTP suite passed. Chromium checked the default and opt-in states, refused to replace an existing draft, rejected an eligible phrase followed by unrelated text, preserved the setting after reload and saved only the edited note after confirmation.

## 2027-01-02 · Dictation preview retention

Voice controls can clear a completed, unsaved transcript after one minute. The browser stores the preference only. Closing the controls, hiding the tab and leaving the chat still discard the preview in either mode. Recognition listens for a single turn and still requires an explicit start.

The production build passed. Chromium with simulated speech verified no expiry timer in the default mode, a one-minute timer in the stricter mode, an unchanged typed draft after expiry, and preference persistence without activating the microphone. The existing simulated dictation, playback and interruption checks also passed. Physical speech acceptance remains open.

## 2027-01-02 · Scoped Wikipedia research

An active account chat can search English Wikipedia from Context. Only the terms entered in the form leave Echo, and only when the user submits it. Article links and descriptions stay in the panel and are never added to a model request. Tool activity and account export record the outcome and result count without retaining the terms or articles.

The production build and repeat migration passed. The two-account suite checked unauthorized and invalid requests, found the real Tide article, verified branch and account isolation, and confirmed the transcript and revision were unchanged. Chromium verified real results, zero matches, a recoverable connectivity error, and audit persistence after reload. Live model keys and a device with on-device speech remain necessary for acceptance; account replies do not enable legacy Gmail, Calendar or shell tools.

## 2027-01-02 · Private workspace staging

Refreshed the existing private Amp preview to `de3935e`. The staging migrations applied and skipped on rerun. Chromium confirmed that the signed-out Conversations route redirects to Account, verified a new test account through the local mail sink, then opened Conversations and saved a message at 390 CSS pixels without horizontal overflow. The account API returned the saved chat, and signing out removed access again.

Staging does not send external verification email or offer Google sign-in or model replies. The preview uses disposable data, and production was not changed.
