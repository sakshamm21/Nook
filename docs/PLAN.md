# "Nook" — a featherweight pop-up to-do app for your PC

> Working name: **Nook** (a small corner of your screen where your day lives). Rename freely.

## 1. Vision

A tiny always-ready window that appears the instant you press a hotkey, lets you capture or check off tasks in under 3 seconds, and disappears. It is not a giant project-management suite. It is the **fastest path between "I just thought of something" and "it's safely captured"**, plus a calm view of what matters *today*.

**Principles**
1. **Instant** – appears in <100 ms, small footprint, ~0% CPU when hidden (see measured numbers in section 9).
2. **Keyboard-first** – everything reachable without the mouse; mouse also works nicely.
3. **Local-first & private** – your data lives in one file on your PC. No account, no cloud.
4. **Clean and quiet** – solid flat window, light animations, no clutter.
5. **Opinionated** – focuses on *today*, not on infinite backlogs.

## 2. How it behaves (the "widget-but-not-a-widget" form)

- Lives in the **system tray**; starts with Windows (optional), hidden.
- **Global hotkey** (default `Ctrl+Alt+Space`) toggles a small frameless window (~380×520), appearing near the screen edge or where the cursor is.
- Three window modes:
  - **Pop-up** (default): shows on hotkey, hides when you click away or press `Esc`.
  - **Pinned**: always-on-top, stays visible like a widget; adjustable opacity; click-through toggle.
  - **Mini bar**: a one-line strip showing only your *current focus task* + timer, docked to a screen edge.
- Remembers position and size; snaps to screen corners/edges.

## 3. Features

### MVP (v0.1) — the core loop
- Quick-add input always focused on open.
- **Natural-language capture**: `call dentist tomorrow 5pm !high #health` → title, due date/time, priority, tag parsed live with chips shown before you hit Enter.
- Task list with check-off animation, undo (`Ctrl+Z`), delete, edit inline.
- Views: **Today**, **Upcoming**, **Inbox**, **Done**.
- Priorities (4 levels), due dates, tags.
- Subtasks (checklist inside a task).
- Local persistence (SQLite), auto-saved.
- Tray icon, global hotkey, launch-on-startup, dark/light/system theme.

### v0.2 — make it genuinely useful daily
- **Reminders** via native OS notifications, with Snooze (10 min / 1 hr / tomorrow) right from the toast.
- **Recurring tasks** (daily, weekdays, weekly, monthly, "every 3 days").
- **Lists/Projects** (Work, Personal, Study…) with colors and icons.
- **Command palette** (`Ctrl+K`): jump to list, run actions, change theme, search everything.
- Drag-and-drop reorder; multi-select with bulk actions.
- Markdown notes on a task.
- Search with filters (`tag:`, `due:today`, `priority:high`).

### v0.3 — the "wow" layer
- **Today Planner**: morning prompt "Pick your Top 3" — a short ritual that keeps the day focused; evening wrap-up showing what got done and offering to roll over leftovers.
- **Focus timer (Pomodoro)** attached to a task; mini-bar shows the countdown; logs time spent per task.
- **Streaks & stats**: tasks done per day, focus minutes, weekly heatmap, gentle (non-guilt-trippy) insights.
- **Themes**: dark and light (auto-switch with system), accent colors, a few handcrafted palettes (Midnight, Paper, Sakura, Terminal), all built on CSS variables so more can be added later. Solid flat window, no glass/blur.
- Sound + subtle confetti/pulse on completing a Top-3 task (toggleable).
- Smart "Now" suggestion: surfaces the single task that best fits the moment (due soonest × priority).

### Later / ideas (parking lot)
- Sync between devices via a plain folder (Syncthing/Dropbox/Git) using a conflict-safe JSON/CRDT format.
- Calendar view + ICS import/export.
- Quick-capture from clipboard / selected text via a second hotkey.
- Optional local-LLM or Claude API helper: "break this task into steps", "plan my day".
- Widgets-like HUD for a "daily intention" line.
- Plugin/scripting hooks, CLI (`nook add "..."`).

### Explicit non-goals (to keep it light)
No accounts, no collaboration, no team features, no heavy Gantt/Kanban boards, no telemetry.

## 4. UX sketch

```
┌──────────────────────────────┐
│  Today · Tue 2 Dec     ⚙  📌 │
│ ┌──────────────────────────┐ │
│ │ + Add task… (try "gym 6pm")│ │
│ └──────────────────────────┘ │
│  ★ TOP 3                     │
│  ◯ Finish report      !high  │
│  ◯ Call dentist       5:00pm │
│  ◯ Reply to Sam              │
│  ─────────────────────────   │
│  ◯ Buy groceries   #home     │
│  ◉ ~~Pay bill~~              │
│                              │
│  ▸ Inbox 4   ▸ Upcoming 7    │
│  ⏱ 25:00  Focus on: report   │
└──────────────────────────────┘
```

Key shortcuts: `Ctrl+Alt+Space` summon · `Enter` add · `Ctrl+K` palette · `Ctrl+Enter` complete · `E` edit · `P` cycle priority · `D` set date · `Ctrl+Shift+F` start focus · `Esc` hide.

## 5. Tech stack (chosen for "light as air")

| Layer | Choice | Why |
|---|---|---|
| App shell | **Tauri 2** (Rust) | Uses the OS webview → ~4 MB installer. WebKitGTK's web process dominates RAM (see section 9). Native tray, global shortcuts, notifications, autostart plugins. |
| UI | **React + TypeScript + Vite** | Fast to build; huge ecosystem. (Svelte is the alternative if you prefer even smaller.) |
| Styling | Plain CSS + CSS variables for themes (*built instead of Tailwind: smaller, no build step*) | Consistent theming; adding a theme is one CSS block |
| Animation | CSS transitions (*built instead of Framer Motion: zero extra JS*) | Light check-off feedback |
| State | **Zustand** | Tiny, simple |
| Storage | **SQLite** via `tauri-plugin-sql` | Reliable, queryable, single local file |
| Date parsing | **chrono-node** | Natural-language dates |
| Tests | Vitest (logic + SQLite repository on the real migration) + `scripts/smoke-test.sh` (real binary under Xvfb/openbox/xdotool) | |
| Packaging | Tauri bundler → `.deb`, `.rpm`, `.AppImage` (Linux). Windows/macOS possible later | |

> **Decision: Linux first.** Tauri uses WebKitGTK on Linux. Needs `libwebkit2gtk-4.1`, `libayatana-appindicator3` (tray), and build tools.

### Linux-specific realities (important)
- **Global hotkey:** works on X11. On **Wayland**, apps can't grab global keys directly. Fallbacks: (a) use the XDG GlobalShortcuts portal (KDE/recent GNOME), (b) run under XWayland, (c) ship a CLI `nook toggle` that you bind to a key in your desktop's own keyboard-shortcut settings. Plan: implement (c) first (works everywhere), add native hotkey where supported.
- **Tray icon:** KDE, XFCE, Cinnamon work out of the box. Stock **GNOME** needs the "AppIndicator" extension. The app must also work with no tray (hotkey/CLI only).
- **Window placement / always-on-top:** reliable on X11; Wayland compositors may ignore app-set position/always-on-top. Pinned mode may need a "keep above" rule from the desktop on GNOME-Wayland.
- **Notifications:** via freedesktop notifications (works everywhere), with action buttons for Snooze where supported.
- **Autostart:** a `~/.config/autostart/nook.desktop` entry.
- **Theme auto-switch:** follow the system via `prefers-color-scheme` (works with GNOME/KDE dark mode), plus manual override.

## 6. Data model (SQLite)

```
lists(id, name, color, icon, sort, archived)
tasks(id, title, notes_md, list_id, status[todo|done|dropped],
      priority[0-3], due_at, remind_at, recurrence_rule,
      is_top3, top3_date, sort, created_at, completed_at, updated_at)
subtasks(id, task_id, title, done, sort)
tags(id, name) ; task_tags(task_id, tag_id)
focus_sessions(id, task_id, started_at, duration_sec, completed)
settings(key, value)   -- hotkey, theme, opacity, startup, etc.
```

Backups: automatic daily copy of the DB to a `backups/` folder (keep last 14) + manual JSON/Markdown export.

## 7. Architecture

```
React UI  ⇄  Zustand store  ⇄  data layer (typed repo functions)
                                    │
                                    ▼
Tauri (Rust):  SQLite · global shortcut · tray · notifications scheduler
               · autostart · window manager (modes, snap)
```

- Reminder scheduler runs in the (hidden, not destroyed) webview: it sleeps until the next `remind_at` (at most 30 s), fires a desktop notification and pops the window with a Snooze/Done banner. *(Built this way instead of in Rust: the Linux notification plugin has no action buttons, so the in-app banner is the snooze UI.)*
- UI window is *hidden, not destroyed*, so summon is instant.

## 8. Repo layout (for GitHub)

```
nook/
├─ src/                # React app
│  ├─ components/  features/  store/  lib/(parser, dates)  themes/
├─ src-tauri/          # Rust: main.rs, tray.rs, shortcuts.rs, scheduler.rs, db migrations
├─ tests/
├─ docs/               # PLAN.md, ARCHITECTURE.md, screenshots
├─ .github/workflows/  # CI: lint + test + build installer artifact
├─ README.md  LICENSE  CHANGELOG.md
```

GitHub plan: private or public repo `nook`; `main` protected-ish; short feature branches; Conventional Commits; GitHub Actions builds the Windows installer on every tag (`v0.1.0` → Release with `.msi`). Issues/Project board seeded from the milestones below.

## 9. Milestones

| # | Milestone | Outcome |
|---|---|---|
| M0 ✅ | Scaffold | Tauri+React runs; tray, hotkey toggles a blank frameless window; repo + CI on GitHub |
| M1 ✅ | Core CRUD | Add/complete/edit/delete tasks, SQLite persistence, Today/Inbox/Done views |
| M2 ✅ | Smart capture | NLP parser with live chips, priorities, tags, subtasks, undo |
| M3 ✅ | Window polish | Pop-up/pinned/mini modes, snapping, themes, startup |
| M4 ✅ | Reminders & recurrence | Native notifications, snooze, repeating tasks |
| M5 ✅ | Lists, search, palette | Projects, `Ctrl+K`, filters, drag reorder |
| M6 ✅ | Planner & focus | Top-3 ritual, Pomodoro, mini-bar, stats |
| M7 ✅ | Hardening | Backups/export, perf pass, a11y, installer, v1.0 release (**release tag still to be pushed by the repo owner**: this build session was not allowed to push tags or create releases) |

**Definition of done for v1.0:** hotkey shows the window promptly; modest idle memory; no data loss (SQLite WAL + daily backups); installer <15 MB.

### Status: all milestones built (v1.0.0 code complete; release tag pending)

Measured and verified on a release build, under a virtual X11 desktop (Xvfb + openbox, software rendering). A real desktop with a GPU will differ in memory.

| Definition of done | Result |
|---|---|
| Hotkey shows the window promptly (target < 100 ms) | **Met**: 53 to 76 ms over 12 runs (includes the cost of spawning `xdotool`) |
| Installer < 15 MB | **Met for `.deb` and `.rpm`** (4.4 MiB each). **Not met for the AppImage** (79 MiB): an AppImage bundles WebKitGTK and GTK, which is inherent to the format. |
| ~0% CPU when hidden | **Met**: 0.3% of one core over 10 s |
| No data loss | SQLite WAL, daily `VACUUM INTO` backups (last 14 kept), JSON/Markdown export. One kill test: 8 tasks added, `kill -9` immediately after the last, then `pragma integrity_check` = ok and 8/8 tasks present, app restarted cleanly. Not a full fault-injection campaign. |
| Idle RAM < 60 MB | **Not met, and cannot be with this stack.** Measured about 220 MB total PSS hidden (Nook process ~95 MB, WebKit web process ~105 MB, network process ~20 MB). WebKitGTK's web process alone is ~100 MB. Disabling WebKit GPU compositing (done in `lib.rs`) saved ~100 MB while the window is shown (323 to 222 MB). Meeting 60 MB would mean replacing the web view (for example a native GTK UI), which was not part of this plan. |

**Accessibility pass (M7):** every theme meets WCAG AA text contrast (4.5:1) for text, muted, accent, danger and warning colours on both background surfaces. This is enforced by `tests/contrast.test.ts`, which found and fixed real failures in the Paper, Sakura and Light themes. Controls have accessible names, the current tab uses `aria-current`, the palette is a labelled combobox/listbox dialog, reminders use `role="alert"` and toasts `role="status"`, focus rings are visible, and `prefers-reduced-motion` disables transitions and confetti. Custom accent colours you pick yourself are not contrast-checked. No screen-reader testing was done.

**Verified end to end against the real binary** (virtual desktop, tray exercised over D-Bus with a fake StatusNotifier host, desktop notifications received by a real notification daemon):

| Feature | Evidence |
|---|---|
| Hotkey show / Esc hide / quick-add stores a parsed task | `scripts/smoke-test.sh`, runs in CI on every push |
| Changing the hotkey in Settings; old key stops working; survives restart | manual run, plus phase 2 of the smoke test |
| Tray item registers; menu has Open Nook, Toggle click-through, Quit; each works | D-Bus `RegisterStatusNotifierItem` + dbusmenu `Event` calls |
| Click-through | clicks passed through the window when on, and worked normally when off |
| Desktop notifications | `dunst` received "Reminder / <task title>" when a reminder came due |
| Autostart | toggling wrote `~/.config/autostart/Nook.desktop` with the right `Exec`; toggling off removed it |
| Window opacity | `_NET_WM_WINDOW_OPACITY` set to ~50% and the window rendered translucent (needs a compositor) |
| Packages | `.deb` installed and passed the smoke test; AppImage passed the smoke test; `.rpm` built, metadata inspected, and its extracted binary passed the smoke test (not installed with `rpm`/`dnf`: there is no RPM-based system here) |

**Still not verified:** behaviour on a real Cinnamon desktop (its own tray applet, notification style, hotkey conflicts with other apps), GPU-accelerated memory use, and installing the `.rpm` with a real package manager.

**Platform note:** libayatana AppIndicator, which Tauri uses for the Linux tray, exposes a menu but no left-click event, so the tray menu (Open Nook / Toggle click-through / Quit) plus the global hotkey are the ways in.

Remembering the window position/size between shows was dropped: the window re-docks to the chosen screen edge each time, and you can still drag it while pinned.

## 10. Risks & mitigations

- **Webview perf on first show** → keep window pre-created and hidden.
- **Global hotkey conflicts** → configurable, with conflict detection.
- **Reminders missed when asleep** → on wake, fire overdue reminders once.
- **Data loss** → SQLite WAL mode, daily backups, export.
- **Scope creep** → anything not in MVP–v0.3 goes to the parking lot.

## 11. Open questions for you (answer when we start)

**Answered:** Linux · dark + light with auto-switch, more themes later (theme system built on CSS variables from day one) · Top-3 ritual and focus timer kept · GitHub repo will be provided by you.

**Your machine:** Linux Mint 22.3, Cinnamon, **X11**; Node v22, Rust 1.99, Git 2.43 installed. So: native global hotkey, tray and always-on-top are all supported; the `nook toggle` CLI becomes optional. System libs to install once: `build-essential libwebkit2gtk-4.1-dev libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev`.

**Still open:**
1. ~~Distro/desktop/session~~ (answered above).
2. Preferred hotkey and default window side (left/right edge or near cursor)?
3. Repo name/URL, once you've created it.

## 12. Next step

Say "go" (and answer any open questions you care about) and I'll start **M0**: scaffold the Tauri + React project, get the tray + hotkey + pop-up window working, and set up the Git repo ready to push to GitHub.
