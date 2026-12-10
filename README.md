# Nook

A featherweight pop-up to-do app for Linux and Windows. Press a hotkey, capture or check off a task in seconds, and it gets out of your way. Everything stays on your machine.

Built with [Tauri 2](https://tauri.app) (Rust) + React + TypeScript + SQLite. See [docs/PLAN.md](docs/PLAN.md) for the original plan and design notes.

## Features

**Window**
- Global hotkey (default `Ctrl+Alt+Space`, changeable in Settings) and a tray menu
- Pop-up mode (hides on `Esc` or when you click away), **Pinned** (always on top) and a one-line **Mini bar**
- Opens on the left or right screen edge, adjustable opacity, click-through toggle, optional start at login
- Dark / light follows your system; extra themes: Midnight, Paper, Sakura, Terminal; accent colours

**Capture**
- Natural-language quick-add with live preview chips:
  `call dentist tomorrow 5pm !high #health @personal`
- `!high` `!med` `!low` (or `!3` `!2` `!1`), `#tag`, `@list` (created if new)
- Repeat: `every day`, `weekdays`, `every week`, `every monday`, `monthly`, `every 3 days`

**Organise**
- Views: Today, Inbox, Upcoming, Done, plus your own coloured lists
- Subtasks, markdown notes, priorities, tags, due date/time, recurring tasks
- Drag to reorder, `Ctrl`/`Shift`-click multi-select with bulk actions, unlimited undo (`Ctrl+Z`)
- Search with filters: `tag:work list:home due:today|tomorrow|overdue|week|none priority:high is:done|todo|top3|recurring`
- Command palette (`Ctrl+K`) for views, lists, actions, themes and task search

**Focus**
- Native desktop reminders; a banner offers Snooze 10 min / 1 hr / tomorrow, or Done
- Morning "pick your Top 3" and an evening wrap-up that can roll leftovers to tomorrow
- Pomodoro focus timer attached to a task (shown in the mini bar), time tracked per task
- Streaks, a 12-week heatmap, a "Now" suggestion, optional chime and confetti on Top 3 wins

**Data**
- One local SQLite file: `~/.config/dev.nook.app/nook.db` (Windows: `%APPDATA%\dev.nook.app\nook.db`)
- Daily automatic backup (last 14 kept): `~/.local/share/dev.nook.app/backups/` (Windows: `%APPDATA%\dev.nook.app\backups\`)
- Export everything as JSON or Markdown: `~/.local/share/dev.nook.app/exports/` (Windows: `%APPDATA%\dev.nook.app\exports\`)

## Keyboard

| Key | Action |
|---|---|
| `Ctrl+Alt+Space` | Show / hide Nook (global, configurable) |
| `Enter` | Add the task you typed |
| `↓` / `↑` or `j` / `k` | Move through tasks (`↓` from the add box) |
| `Space` or `x` | Complete / reopen |
| `Enter` (on a task) | Open details |
| `e` | Rename |
| `p` | Cycle priority |
| `d` | Set date |
| `t` | Toggle today's Top 3 |
| `f` or `Ctrl+Shift+F` | Start a focus session |
| `Delete` | Delete (undoable) |
| `Ctrl+K` | Command palette |
| `Ctrl+F` or `/` | Search |
| `Ctrl+Z` | Undo |
| `Esc` | Close panel / clear / hide window |

## Install

Download from the [Releases](../../releases) page:

- **Linux:** `.deb`, `.rpm` or `.AppImage`, e.g. `sudo apt install ./nook_*_amd64.deb`
- **Windows 10/11:** `Nook_*_x64-setup.exe` (or the `.msi`). Every CI run on `main` also uploads these as the `nook-windows-installers` artifact.

## Develop

**Windows:** install [Rust](https://rustup.rs) (default MSVC toolchain, which pulls in the Visual Studio C++ Build Tools) and Node 22. WebView2 ships with Windows 10/11. Then run the same `npm` commands below; `npm run tauri build` writes the installers to `src-tauri\target\release\bundle\nsis\` and `...\msi\`.

**Linux** system libraries (Debian / Ubuntu / Mint):

```bash
sudo apt install -y build-essential curl wget file libwebkit2gtk-4.1-dev libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev
```

Then:

```bash
npm install
npm run tauri dev     # run the app
npm test              # unit tests (logic + SQLite repository)
npm run lint          # type-check
```

End-to-end smoke test (needs `xvfb openbox xdotool dbus-x11 sqlite3`):

```bash
npx tauri build --debug --no-bundle
npm run smoke
```

Build packages locally with `npm run tauri build`. Push a tag such as `v0.1.0` and GitHub Actions builds and publishes them.

## Footprint

The `.deb` / `.rpm` are about 4.4 MB. Memory is dominated by the system WebKitGTK web view: expect roughly 200 MB total while idle (measured ~220 MB under software rendering). Idle CPU while hidden is about 0.3% of one core. See `docs/PLAN.md` for the measurements.

## Notes for Windows

- **Hotkey** `Ctrl+Alt+Space` and a left-click on the tray icon both toggle the window. The tray icon may start in the hidden-icons overflow (^); drag it onto the taskbar to keep it visible.
- **Reminders** use Windows notifications, which work for the installed app (not `tauri dev`).
- Smoke test (`npm run smoke`) is Linux-only.

## Notes for Linux desktops

- **Hotkey** works on X11. Under Wayland, global hotkeys are not available to apps; bind a key in your desktop's keyboard settings to launch `nook` instead.
- **Tray icon** works out of the box on Cinnamon, KDE and XFCE. Stock GNOME needs the AppIndicator extension. Linux tray icons give Nook a menu (Open Nook, Toggle click-through, Quit) but no left-click event, so use the hotkey or the menu.
- Pinned mode and edge placement are reliable on X11; some Wayland compositors ignore them.

## Project layout

```
src/                 React UI (components/, store.ts, hooks.ts) and lib/ (pure logic)
src/lib/             parser, recurrence, planner, stats, search, repository, markdown
src-tauri/           Rust shell: tray, hotkey, window modes, backups; migrations/
tests/               Vitest unit tests (SQLite repo runs on the real migration)
scripts/             smoke-test.sh (virtual-display end-to-end test)
.github/workflows/   CI and release
```

## License

MIT
