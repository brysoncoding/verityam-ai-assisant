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
