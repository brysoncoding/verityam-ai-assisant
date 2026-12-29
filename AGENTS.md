# ECHO Assistant — Codex Project Context

This file gives Codex durable project context. Read it before making changes, and keep it updated when project decisions change.

## Project identity

- Project name: **ECHO Assistant** (also referred to as ECHO or Verityam).
- Repository: `brysoncoding/verityam-ai-assisant` (the repository name intentionally has the spelling shown here).
- This is a web app / installable web app project, not a native mobile app.
- Treat the repository's current code as the source of truth for its architecture, dependencies, and implemented features. Do not assume a framework or service without checking the code.

## Product direction and known decisions

- The app is intended to be the user's personal AI assistant.
- Branding direction: lightning bolt icon and ECHO identity.
- The user previously requested:
  - Editing sent messages, with a smaller edit control.
  - Starting a new chat when the app opens.
  - An add-to-home-screen option in Settings.
  - Removing all talking / voice features. Treat this as the latest known direction unless the user explicitly changes it.
- A prior icon / branding update appeared inconsistent until the web app was fully refreshed. When checking UI changes, verify after a hard refresh and distinguish browser/PWA caching from a failed code change.

## Working instructions for Codex

1. Inspect the existing implementation before editing. Preserve established patterns and avoid unnecessary rewrites.
2. Do not reintroduce voice, speech, or talking features unless explicitly requested.
3. Keep the app usable as a web app and preserve its installability/PWA behavior when making relevant changes.
4. For UI work, check the actual rendered result and responsive behavior where possible.
5. Run the available lint, type-check, and build commands from the repository's package scripts when practical. Report what was and was not verified.
6. Do not claim a feature is implemented or tested unless the code and checks support that claim.
7. Ask before making broad architectural changes, deleting user data, or changing product behavior beyond the requested task.

## Updating this context

When the user makes a durable product or architecture decision, update this file so future Codex sessions can follow it. Keep sensitive personal information and unrelated ChatGPT conversation history out of this repository.
