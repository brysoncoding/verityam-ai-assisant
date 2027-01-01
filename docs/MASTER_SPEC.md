# Echo platform specification

Echo Assistant shares accounts, conversations, projects and memory across the web/PWA, a Tauri 2 desktop app and Quick Echo. Next.js owns the application backend; PostgreSQL owns application records, S3-compatible storage holds files, and Cloudflare Workers handle edge services and rate limiting.

## Conversation and workspace

- Create conversations with automatic titles. Rename, search, pin, save, archive, restore and delete, with recently deleted recovery. Support Markdown and JSON export.
- Stream, stop, and regenerate responses. Edit, copy and delete messages, collect feedback, read replies aloud, and render Markdown, highlighted code and per-block copy. Upload attachments with previews, progress and error feedback.
- Editing or regenerating creates a branch without rewriting the original. Navigate nested branches within the parent conversation and optionally promote a branch to its own conversation.
- Projects have names, descriptions, colors, icons, scoped instructions, files and conversations. Make projects searchable, retrieve relevant files and show source references. Never apply project instructions to other conversations.
- Preserve history while composing context from recent and relevant turns, summaries, project information and memory. Let users inspect context, refresh summaries, exclude messages and retrieve older information.
- Autosave and sync across interfaces. Cache offline, show pending changes and handle conflicts, retries and duplicates without data loss.
- Build a responsive three-panel workspace: collapsible sidebar for navigation, history, projects, saved chats, memory, tools and settings; center chat with blue user bubbles, model selector, text and voice composer and progress; collapsible context panel for files, memories, tools and sources. The top bar carries Echo branding, conversation title, branches, context toggle, menu and native window controls. Cover keyboard navigation, accessibility, loading, offline, empty and error states.

## Intelligence and accounts

- Give Echo a casual, clever, confident and slightly chaotic personality that gets serious when appropriate. Customize humor, energy, formality and detail.
- Support automatic and manual model choice, a registry, multiple providers, cost-aware routing and fallback. Configure coding, reasoning, everyday and voice tasks separately, and report the actual active model and provider.
- Scope memory to person, conversation, project or current task. Support explicit remember/forget, inspect/edit/delete, automatic-memory preferences, sensitive-data controls and sync.
- Scope and audit web research, files, coding, desktop, productivity and external tools. Confirm consequential actions and never run unrestricted AI-generated shell commands.
- Voice supports intentional microphone activation, visible listening state, live transcripts, turn detection, interruptions, stop speaking, voice and speed settings, text fallback and configurable retention. Never activate at startup or record silently.
- Support email/password, Google sign-in, verification and recovery, sessions and devices, account export and deletion. Keep Google account sign-in separate from Gmail and Calendar permissions. Use system-browser OAuth with a secure callback on desktop.
- Store accounts, sessions, conversations, messages, branches, projects, memories, files, integrations, usage and feedback with ownership isolation. Validate inputs, apply migrations and indexes, rate-limit requests, back up data and run file processing/indexing off the request path. Separate development, staging and production.

## Linux desktop and Quick Echo

- Keep Electron until Tauri passes native acceptance. Start Tauri by loading the hosted Next.js app; do not static-export it. Use one process with main and Quick Echo windows, secure local IPC, optional tray, native notifications, app/dock launchers and a standard desktop entry.
- Use a centered Waybar mascot to toggle a roughly 380–420 × 500–560 px popup directly below the button. Dismiss on outside click without quitting; keep chat state and allow continuing, starting or selecting chats. After explicit activation allow text, voice and hands-free turns.
- Support background startup, a customizable global shortcut (check Super+E for conflicts), active monitor and workspace positioning, display scaling, accessibility, local cache, offline queue and update checks. Discover the installed dock and provide backups, disable, uninstall and restoration for each integration.

## Brand and release

- Echo is a crowned electric-blue lightning bolt, with expressive brows and a mischievous grin. Use normal, thinking, excited, confused, listening and focused expressions. Mark provisional art until final artwork arrives.
- Use Geist Sans and Mono. Palette: Electric Blue `#3B82F6`, Midnight Navy `#0B1020`, Obsidian `#080B12`, Ice White `#F5F7FB`, Royal Gold `#F5C542`, Slate `#64748B`. Provide Echo Dark by default, Light, AMOLED and system themes.
- Supply primary, simplified and monochrome logos; icons for desktop, Waybar, dock, website and notifications; and expression assets. Prefer SVG and export needed PNG sizes.
- Animate idle, thinking, listening, responding, success, error and popup transitions with reduced-motion support; typical transitions take 200–300 ms. Sounds are optional and off by default. Onboarding is skippable and covers themes, communication preferences, accounts, Quick Echo and the first chat.
- Target Omarchy/Arch first, then AppImage and Debian/Ubuntu. Provide GitHub Releases, a download page with stable/history, requirements, install and verification guidance, and CI for tests, packages, checksums and release preparation. Use signed update metadata and verified artifacts where supported and respect package-manager ownership.
- Use development, beta and stable channels. Milestones: internal, `0.1.0-alpha.1`, `0.9.0-beta.1`, `1.0.0-rc.1`, `1.0.0`. Production release requires approval and no open critical or high-severity bugs.

Pelican Panel is required for separate infrastructure management. It must not replace Echo's database or AI backend. See the [implementation stage](IMPLEMENTATION_PLAN.md#pelican-panel-runs-separately).
