# Echo implementation plan

Start with the backend and accounts; keep the existing browser app usable while replacing local-only features in tested stages. Track stage results and handoffs in [PROGRESS.md](PROGRESS.md).

| Stage | Deliverable | Gate before proceeding |
| --- | --- | --- |
| 1–2 | Audit application and infrastructure; capture repo baseline and local checkpoints | Evidence distinguishes public checks from private infrastructure and records the baseline build |
| 3 | PostgreSQL access and versioned migrations; plan object storage, file jobs and environment setup as their consumers arrive | Apply migrations and test against disposable PostgreSQL; current PWA still builds without a database |
| 4 | Accounts, email verification/recovery, Google sign-in, sessions/devices, export/deletion | Test two accounts, session revocation and real callback and mail flow before rollout |
| 5 | Authenticated conversation CRUD and import, branching, scoped projects and files, sync and export | Verify history survives edits, retries do not duplicate data, and unrelated accounts and projects cannot read it |
| 6 | Model routing and streaming, context and memory, scoped tools, voice | Verify visible provider/fallback, permissions and explicit microphone behavior |
| 7 | Responsive main application workspace | Check empty, loading, error, offline, branch and context states across widths and keyboard navigation |
| 8 | Tauri shell for the hosted app and native services | Verify login, same-origin navigation boundaries and packaging before retiring Electron |
| 9 | Quick Echo, Waybar, Hyprland, shortcuts and launchers | Verify a real Omarchy install, multi-monitor behavior, and full restoration |
| 10 | Mascot assets, themes, animation and onboarding | Inspect rendered states; verify reduced motion and mark placeholder art |
| 11 | Pelican Panel and Wings | Restore a disposable deployment and get approval before paid or public hosting |
| 12 | Arch package, AppImage, Debian package, download page and prepared releases | Verify installation, update, verification and uninstallation on target distributions |
| 13 | Performance and launch | Follow [TESTING.md](TESTING.md); require approval to publish or deploy |

Update progress after each verified stage. Create Git checkpoints before major changes. Keep GitHub Issues as the release defect list when write access is available. Keep rollout steps distinct from local work, and get approval before writes to shared databases, destructive operations, paid infrastructure or production releases.

## Pelican Panel runs separately

1. Confirm a supported OS, capacity, domains, database engine/version from current Pelican documentation, storage for workloads and backups, and who owns updates. Choose isolated Panel and Wings environments; do not put them on the Echo database.
2. Install Panel in a disposable environment. Configure its database and credentials, restrict the initial admin account and enable available MFA. Verify the Panel is usable before connecting Wings.
3. Install Wings and its supported container runtime on an isolated node. Register the node, configure bind addresses, port allocations, firewall and trust settings; test a disposable workload and constrain access to the management endpoints.
4. Configure private or approved public DNS/TLS with renewal monitoring. Back up the Panel database, configuration and workload data. Test a clean restore including node re-registration, and record monitoring, upgrade and recovery procedures.
5. Only after approval, provision or expose the intended environment. Keep any future Echo connector separate, restricted to explicitly authorized API operations and auditable.
