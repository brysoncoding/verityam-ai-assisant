# Echo architecture decisions

| Decision | Reason and consequence |
| --- | --- |
| Preserve the current Next.js routes and PWA during platform work | The web app is already deployed. Database and account features must be additive until the new paths are validated. Browser history is not silently uploaded. |
| Treat legacy Google tools separately from Google sign-in | The current UI disables account access while legacy server handlers still exist. New sign-in is identity-only. Before exposing tools again, enforce server-side scopes and approvals independently of the UI. |
| Keep PostgreSQL canonical and migrations out of app startup | Repeated or concurrent serverless initialization should not perform DDL. Apply reviewed migrations deliberately with separate permissions before enabling dependent features. |
| Store private project objects behind a database reservation | An account and project check governs every read. Stable upload IDs let retries reuse a reservation; the deletion outbox lets a maintenance worker retry cleanup separately. Only bounded UTF-8 files are accepted until other formats have an explicit processing path. |
| Disclose the reply route before sending account context | The registry exposes configured providers only. Auto routes by task and favors a smaller model for everyday chat. Only Auto can try one disclosed alternate on a retryable failure before any text. Manual requests never switch. |
| Keep saved memories out of replies by default | Users select exact memory revisions for one reply. Conversation memories stay on their exact transcript; branches inherit project memory scope through the root. Changing or forgetting a memory does not rewrite generated replies. |
| Enforce memory sharing restrictions on the server | A memory marked “Keep out of model replies” remains available to its owner and in the library export. Echo rejects even a valid reference to it before sending a request to a provider. The restriction applies to the memory record, not to copies of the same text in other context. |
| Suggest memories locally and require review | A synced opt-in enables a small set of fixed preference phrases. Echo does not analyze arbitrary text for memories, call a provider to extract them, or write a memory without confirmation. |
| Require local speech services for voice controls | Echo does not upload audio or fall back to cloud recognition. Dictation can download a language pack on request without starting the microphone. The user reviews the transcript before adding it to a draft. |
| Load hosted Next.js in Tauri; leave Electron on its existing branch | Current features depend on server routes. Preserve the reference and defer retirement until the replacement passes native acceptance on Omarchy. |
| Verify Worker bindings and Omarchy config separately | A public response does not verify Cloudflare bindings, and the Debian orb cannot validate the user's monitors, bar or shortcut conflicts. No config is rewritten in place. |
| Keep Pelican isolated | Panel and Wings manage infrastructure and workloads; they do not provide Echo authentication, persistence or model routing. |
