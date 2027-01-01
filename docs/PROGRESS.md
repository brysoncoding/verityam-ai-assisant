# Echo development progress

Start here when resuming. Requirements live in [MASTER_SPEC.md](MASTER_SPEC.md), and the ordered stage gates live in [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md).

- [x] Audit the Git baseline and inspect publicly reachable infrastructure.
- [x] Establish repository docs and a pre-platform checkpoint.
- [ ] Establish and verify the PostgreSQL foundation.
- [ ] Implement unified accounts and authentication.
- [ ] Implement conversations, branches, projects and synchronization.
- [ ] Implement AI routing, memory, scoped tools and voice.
- [ ] Build the main workspace redesign.
- [ ] Build the Tauri shell and verify the Electron replacement.
- [ ] Build and verify Quick Echo and Omarchy integrations.
- [ ] Add mascot, themes and onboarding.
- [ ] Set up and recover a separate Pelican deployment.
- [ ] Prepare signed packages, channels and download page.
- [ ] Complete cross-platform testing and launch preparation.

## 2027-01-01 · Audit and checkpoint

Reviewed `origin/main` at `80045c5` and the Electron files/workflow in `origin/codex/linux-downloads`. The local `echo/checkpoint-pre-platform` points at the untouched base; development is on `echo/platform-foundation`. The initial documentation and updated project context record the approved direction and current architecture.

Vercel's home, download, manifest and Google status endpoints responded with HTTP 200; the status response says Google is disabled. The Worker root returned HTTP 404 with its service name. GitHub's public releases list was empty. Local dependency installation succeeded. `npm run lint` fails at baseline because the script calls `next lint`, which the installed Next.js version no longer provides.

Still needed for infrastructure acceptance: Worker source or read access to bindings/config, provider credentials in a non-production environment, and access to an Omarchy machine for desktop acceptance. No production credentials, deploys or infrastructure changes were used.

Next: implement and test the PostgreSQL setup locally without changing the browser data path.
