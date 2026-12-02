# Changelog

## 1.0.0

First complete version of the plan (M0 to M7).

- Pop-up window on a global hotkey (default `Ctrl+Alt+Space`), tray icon, Esc / click-away to hide
- Pinned (always on top) and mini-bar modes, adjustable opacity, click-through, left/right edge
- Quick-add with natural language: dates, times, `!priority`, `#tags`, `@list`, recurrence
- Today / Inbox / Upcoming / Done views, lists, subtasks, markdown notes, drag-to-reorder, multi-select
- Search with filters (`tag:`, `list:`, `due:`, `priority:`, `is:`), command palette (`Ctrl+K`), undo
- Native reminders with snooze, recurring tasks
- Morning Top 3 planner, evening wrap-up, Pomodoro focus timer, streaks and heatmap, "Now" suggestion
- Themes: system auto light/dark, Light, Dark, Midnight, Paper, Sakura, Terminal, accent colours
- Accessibility: all themes meet WCAG AA text contrast (tested), labelled controls, reduced-motion support
- Fixed during final verification: window could open half off-screen on first show; stale global hotkey could keep firing after changing it; settings controls sat under the scrollbar; autostart errors are now shown instead of swallowed
- Local SQLite storage, daily backups (last 14 kept), JSON / Markdown export
