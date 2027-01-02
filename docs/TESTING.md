# Echo verification

Run each stage against disposable data and record the revision, environment, checks and limitations in [PROGRESS.md](PROGRESS.md). Never use production keys or mutate production to prove a local feature.

## Web and database

- Install dependencies, run lint and type checking where available, and build with `npm run build`. Serve the build locally and check `/`, `/download`, `/manifest.webmanifest` and an API request. Separately test authorized Groq, Replicate and Google functionality in staging when credentials are available.
- For authentication, verify email confirmation, login/recovery, Google callback, session/device revocation, account export and deletion. Use two accounts and confirm cross-account requests cannot read, modify or link records.
- For conversations and projects, verify branching preserves original history, retrieval honors project scope, and offline retries do not duplicate messages. Cover history, archive/recovery, upload failures, export and concurrent edits. Restore a database and object-storage backup to a fresh environment and verify application reads.
- Exercise model selection and fallback, streaming/stop, memory scope and sensitive-data controls, tool permissions and confirmations, and voice activation, interruption, transcript, retention and text fallback. Inspect responsive widths, keyboard access, themes and reduced motion.

## Native and release

- On Omarchy, exercise startup, both windows, Waybar/dock, shortcuts, outside-click dismissal, single instance, multiple monitors, scaling, workspace changes, background mode and notifications. Verify microphone inactivity until activation. Test integration backup, disable, uninstall and restoration against pre-existing config.
- Install, update, verify signatures/checksums and uninstall each supported package in a clean target environment. Verify Pelican Panel and Wings on separate infrastructure, including backup/restore and workload networking.
- Collect cold startup and warm Quick Echo-open timing, local input latency and idle CPU/RAM on a documented machine. Targets: warm popup <300 ms, startup <3 s where feasible, interaction <100 ms, idle RAM <200 MB where feasible and CPU <1%. Report measured results and deviations.
- Before stable, close critical/high defects, document known limitations and verify the exact packages and update metadata prepared for release.

## Run accounts locally

1. Start an empty, disposable PostgreSQL database and a local SMTP capture server. Copy `.env.example` to `.env.local`, set `DATABASE_URL` and set `BETTER_AUTH_SECRET` to a randomly generated secret of at least 32 bytes. Configure `BETTER_AUTH_URL` for the exact test origin and set `SMTP_URL` and `SMTP_FROM` for the local mail sink.
2. Run `npm ci` and `npm run db:migrate` from the repository root. A second run should report no pending migrations. Never point these checks at production. Keep migrations forward-only; test backup and restore separately.
3. Run `npm run dev` and open **Settings → Open account**. Sign up, open the captured verification link, sign in, then sign in again with a separate browser session. Revoke the second device and confirm it signs out. Request a password reset and confirm the old session no longer opens the profile. Verify the download contains the signed-in profile only. Request deletion for the disposable account: opening the captured email link and canceling must leave the account intact. Reopen the link, confirm deletion and verify the account is gone while local chats and memory remain.
4. For Google testing in a controlled environment, configure the separate identity-only OAuth client to callback to `${BETTER_AUTH_URL}/api/auth/callback/google`. Verify the full callback with a test account before rollout. For deployed environments, use HTTPS, separate migration and runtime roles, a verified TLS database connection, and set `ECHO_AUTH_CLIENT_IP_HEADER` only to a header the trusted ingress replaces. Without that setting, the limiter shares a counter per endpoint.

Without account configuration, the PWA and existing routes continue to work and the account endpoints return HTTP 503. Without SMTP, email signup, password reset and deletion are unavailable. Account offers a profile export and a separate library export; both leave browser-local chat and memory untouched.

## Accept staging sign-in

Use a separate Google Cloud Web application client in testing mode and add the approved Google account as a test user. Set `ECHO_SIGN_IN_GOOGLE_CLIENT_ID` and `ECHO_SIGN_IN_GOOGLE_CLIENT_SECRET` in staging secrets, and register the exact HTTPS callback above. In a clean browser profile, complete Google consent and confirm Echo opens the correct account, retains the session through reload, and revokes access on sign-out. Verify that consent requests identity only and that the separate Gmail and Calendar connection remains disabled.

Configure staging-only `SMTP_URL` and `SMTP_FROM` with an approved provider and recipient. Verify signup, reset and deletion messages arrive at that inbox, their links stay on the staging host, and the expected account changes occur only after completing each flow. The local SMTP sink and Google authorization URL checks do not cover these external steps.

## Verify conversation ownership and retries

Serve the build with a fresh disposable database, local SMTP capture, and `BETTER_AUTH_URL=http://127.0.0.1:53002`. Run `node tests/conversations.mjs` with `ECHO_TEST_MAILBOX` pointing at the mail sink's Unix socket. The test creates two verified `.test` users and checks the public API for ownership, concurrent updates, retried writes, recoverable deletion and exports. Use a fresh database each run; the script leaves its disposable rows in place.

## Verify project files

Create a private, environment-specific S3-compatible bucket and set the `ECHO_FILES_*` variables from `.env.example`. Grant access only to the `echo/project-files/` prefix; the web app needs `PutObject` and `GetObject`, and the cleanup job needs `DeleteObject`. Keep public access disabled. Run the conversation test with `ECHO_TEST_PROJECT_FILES=1` against disposable accounts, database and object storage.

Run `npm run files:cleanup` on a maintenance worker using Node 22.18 or newer. The job expires abandoned uploads after one day and deletes objects queued by file or account deletion after a one-minute grace period. A storage failure leaves the deletion queued. Monitor job failures and queue age. For a versioned bucket, configure noncurrent-version retention separately so account deletion does not leave older copies indefinitely.

Run `npm run files:index` on the maintenance worker to index pending UTF-8 uploads in bounded batches. The worker reads private objects and writes searchable excerpts into PostgreSQL. Failed reads remain pending and back off. Set `ECHO_TEST_INDEX_FILES=1` alongside `ECHO_TEST_PROJECT_FILES=1` with the same disposable database and bucket environment in the test process to verify distinct file search results for two projects.

## Verify account replies

Run `PORT=53004 node tests/fixtures/groq.mjs` as a local fixture. Start the disposable app with `ECHO_ACCOUNT_GROQ_API_KEY=local-fixture` and `ECHO_ACCOUNT_GROQ_BASE_URL=http://127.0.0.1:53004/openai/v1`, then run the conversation suite with `ECHO_TEST_ACCOUNT_REPLIES=1`. The suite verifies the streaming protocol, project inheritance, duplicate reply requests, cancellation and provider failure. With file indexing checks enabled too, it verifies that a reply receives the matching excerpt from its own project and that the source reference survives a fork. The fixture does not contact Groq. Leave the base URL unset for live Groq and use an approved staging-only credential.

To verify both providers, also start the disposable app with `ECHO_ACCOUNT_OPENAI_API_KEY=local-fixture` and `ECHO_ACCOUNT_OPENAI_BASE_URL=http://127.0.0.1:53004/v1`, then add `ECHO_TEST_MODEL_ROUTING=1` to the suite. It checks task routing, provider disclosure, successful fallback after a retryable failure, no fallback for manual requests or partial output, and saved model attribution. Neither fixture endpoint contacts a real provider. Leave both base URL overrides unset for live checks and use approved staging credentials.

For live routing acceptance, use a disposable account with synthetic chat and project data. Verify one manual reply per provider, then an Auto reply for each task choice. Check that the displayed provider list matches the staged setup and that the completed reply retains its actual provider and model after reload. Check Stop during a stream and confirm it leaves the original user message intact. Keep deliberate outage and partial-response tests on the fixtures.

## Verify Wikipedia research

Run the conversation suite with `ECHO_TEST_WIKIPEDIA=1` to add one live Wikipedia search for the public term `tide`. The test checks that the returned links stay on Wikipedia, the audit entry contains no search text, only that chat’s owner can see it, and the transcript is unchanged. Without the flag the suite still checks unauthorized access and input validation and makes no outgoing Wikipedia request.

## Verify on-device voice

On HTTPS with an on-device recognition language pack and a local playback voice installed, open a signed-in draft. Confirm opening the page and expanding Voice controls do not ask for the microphone. Start dictation, speak, check the visible listening state and live preview, then stop. The preview must stay out of the draft until you add it, and the account must not receive it until you save the message. Deny permission in a second session and confirm typing still works. Check playback speed and voice, stop playback, then start dictating while reading aloud to verify playback stops. Close the controls, hide the tab, and switch chats while listening to verify recognition aborts in each case. A simulated speech API verifies the app’s state transitions; it cannot verify a physical microphone, language pack, or speaker.

Leave a typed note in the composer and select **Clear after 1 minute** under **Unsaved transcript**. Dictate and stop without adding the preview. After one minute only the preview should disappear. Reload and confirm the browser remembers the setting without activating the microphone.
