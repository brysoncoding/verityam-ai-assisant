# Echo architecture

Keep Next.js as the common server for Echo's clients. The initial PostgreSQL work is additive: the existing app can run with its current browser storage and does not require a database on startup.

## What the audit found

| Boundary | Observed state |
| --- | --- |
| Browser and PWA | `app/page.tsx` owns chat submission and memory; `Chat.tsx` saves history and derives titles locally. An install component wraps chat requests to add recent context and route calendar creation. `Message.tsx` renders a Markdown subset. Vercel returned HTTP 200 for `/`, `/download` and the manifest. |
| Next.js API | `/api/chat` uses Groq, returns JSON and optionally extracts memory. Recovery lives in `/api/echo-recovery` plus browser and server instrumentation. `/api/image` uses Replicate. `/api/mcp` exposes chat, image and reachability tools; its default URL points at Vercel. Provider credentials were unavailable locally. |
| Google | The status API reports `{connected:false,disabled:true}`, confirmed live. UI access is disabled, but existing OAuth and API handlers remain. Echo does not have application sign-in. Do not treat the disabled UI as server-side authorization. |
| Desktop | `origin/codex/linux-downloads` has the Electron wrapper and AppImage/DEB workflow; `main` lacks them. GitHub listed no published releases. The wrapper loads Vercel by default. This Debian orb has no Omarchy, Hyprland or Waybar configuration to inspect. |
| Cloudflare | The provided Worker returned its Echo JSON 404 at `/`. No Worker source or bindings are present in the inspected Git refs. Route contracts, D1, Durable Object and deployment settings remain unverified. |
| Data and operations | No canonical account/database, object storage, file jobs, tests or main-branch CI existed at the baseline. Pelican was not present. |

## The first database-backed path is opt-in

The Node.js account API delegates credential, verification and session handling to Better Auth. It reads a PostgreSQL connection only when account configuration is present. `npm run db:migrate` applies the reviewed schema separately. The profile export reads its identity from the session; existing chat, local memory and legacy integrations do not depend on this path.

## Target ownership

- **Next.js** owns authentication, account-scoped APIs, provider routing, context assembly and authorization for tools. Browser data remains local until the owner explicitly chooses to import it. Derive ownership from the authenticated session; never from a client-supplied owner ID.
- **PostgreSQL** owns account identities, sessions and application records. Keep conversation revisions, branches and client mutation identifiers durable; enforce same-owner references and test reads and writes with two accounts.
- **S3-compatible storage and jobs** own file bytes and indexing, while PostgreSQL tracks file ownership and processing state. Approve upload/download access in Next.js before issuing bounded grants. Retrieve files only within authorized scope.
- **Cloudflare** provides edge services such as rate limiting. Keep it outside the canonical application data path until the deployed interface is verified. Keep **Pelican Panel and Wings** operationally separate from Echo.
- **Tauri** owns window lifecycle, native notifications, shortcuts and Waybar IPC. Give the hosted webview no privileged native commands by default. Keep privileged native controls narrow and origin-scoped, and use a system browser for OAuth.
