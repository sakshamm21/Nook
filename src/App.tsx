import { useEffect, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useStore } from "./store";
import type { View } from "./store";
import { useNow, useVisible } from "./hooks";
import { inTauri } from "./lib/native";
import { pickNow } from "./lib/planner";
import type { Priority } from "./lib/types";
import { QuickAdd } from "./components/QuickAdd";
import { TaskList } from "./components/TaskList";
import { Nav } from "./components/Nav";
import { Palette } from "./components/Palette";
import { Planner, WrapUp } from "./components/Rituals";
import { Stats } from "./components/Stats";
import { Settings } from "./components/Settings";
import { FocusBar, Reminders, Toast } from "./components/Overlays";
import { MiniBar } from "./components/MiniBar";

const TITLES: Record<View["kind"], string> = {
  today: "Today", inbox: "Inbox", upcoming: "Upcoming", done: "Done", list: "List",
  stats: "Stats", settings: "Settings", planner: "Plan your day", wrapup: "Wrap-up",
};

function hideWindow() {
  if (inTauri()) void getCurrentWindow().hide();
}

export default function App() {
  const s = useStore();
  const visible = useVisible();
  const now = useNow(60_000);
  const [searchOpen, setSearchOpen] = useState(false);
  const addRef = useRef<HTMLInputElement>(null);
  const orderedRef = useRef(visible.ordered);
  orderedRef.current = visible.ordered;

  useEffect(() => void s.init(), []); // eslint-disable-line react-hooks/exhaustive-deps

  // reminders: sleep until the next one is due (checked at least every 30s)
  useEffect(() => {
    if (!s.ready) return;
    let timer = 0;
    const loop = async () => {
      let delay = 30_000;
      try {
        const next = await useStore.getState().checkReminders();
        if (next !== null) delay = Math.min(30_000, Math.max(1000, next - Date.now()));
      } catch (e) {
        console.warn("nook: reminder check failed", e);
      }
      timer = window.setTimeout(loop, delay);
    };
    void loop();
    return () => clearTimeout(timer);
  }, [s.ready]);

  // focus / break timer completion
  useEffect(() => {
    if (!s.focus) return;
    const id = setInterval(() => {
      const f = useStore.getState().focus;
      if (f && Date.now() >= f.endsAt) void useStore.getState().stopFocus(true);
    }, 1000);
    return () => clearInterval(id);
  }, [s.focus]);

  // whenever the window is shown: focus the add box, maybe run a daily ritual
  useEffect(() => {
    const onFocus = () => {
      useStore.getState().maybeRitual();
      setTimeout(() => addRef.current?.focus(), 30);
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, []);

  // keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const st = useStore.getState();
      const el = e.target as HTMLElement;
      const typing = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement;
      const ctrl = e.ctrlKey || e.metaKey;

      if (ctrl && e.key.toLowerCase() === "k") {
        e.preventDefault();
        st.setPalette(!st.paletteOpen);
        return;
      }
      if (st.paletteOpen) return;
      if (ctrl && e.key.toLowerCase() === "f" && !e.shiftKey) {
        e.preventDefault();
        setSearchOpen(true);
        return;
      }
      if (ctrl && e.shiftKey && e.key.toLowerCase() === "f") {
        e.preventDefault();
        const id = st.cursorId ?? pickNow(st.tasks, Date.now())?.id ?? null;
        st.startFocus(id);
        return;
      }
      if (ctrl && e.key.toLowerCase() === "z" && !typing) {
        e.preventDefault();
        void st.undo();
        return;
      }
      if (e.key === "Escape") {
        if (st.expandedId !== null) st.setExpanded(null);
        else if (st.selected.size > 0) st.clearSelection();
        else if (searchOpen || st.query) {
          st.setQuery("");
          setSearchOpen(false);
        } else hideWindow();
        return;
      }

      const ordered = orderedRef.current;
      if (typing) {
        if (e.key === "ArrowDown" && el.classList.contains("add") && ordered.length > 0) {
          e.preventDefault();
          (el as HTMLInputElement).blur();
          st.setCursor(ordered[0].id);
        }
        return;
      }
      if (st.view.kind === "stats" || st.view.kind === "settings" || st.view.kind === "planner" || st.view.kind === "wrapup") return;

      const idx = ordered.findIndex((t) => t.id === st.cursorId);
      const task = idx >= 0 ? ordered[idx] : undefined;
      const move = (d: number) => {
        if (ordered.length === 0) return;
        const next = ordered[Math.min(ordered.length - 1, Math.max(0, (idx < 0 ? (d > 0 ? -1 : ordered.length) : idx) + d))];
        st.setCursor(next.id);
      };
      switch (e.key) {
        case "ArrowDown": case "j": e.preventDefault(); move(1); break;
        case "ArrowUp": case "k": e.preventDefault(); move(-1); break;
        case " ": case "x": if (task) { e.preventDefault(); void st.toggleDone(task.id); } break;
        case "Enter": if (task) { e.preventDefault(); st.setExpanded(st.expandedId === task.id ? null : task.id); } break;
        case "e": if (task) { e.preventDefault(); st.setEditing(task.id); } break;
        case "p": if (task) { e.preventDefault(); void st.patch(task.id, { priority: ((task.priority + 1) % 4) as Priority }, "priority"); } break;
        case "t": if (task) { e.preventDefault(); void st.setTop3(task.id, !(task.isTop3)); } break;
        case "f": if (task) { e.preventDefault(); st.startFocus(task.id); } break;
        case "d": if (task) {
          e.preventDefault();
          st.setExpanded(task.id);
          setTimeout(() => document.querySelector<HTMLInputElement>(".detail input[type=date]")?.focus(), 30);
        } break;
        case "Delete": case "Backspace": if (task) { e.preventDefault(); void st.remove(task.id); } break;
        case "/": e.preventDefault(); setSearchOpen(true); break;
        default:
          if (e.key.length === 1 && !ctrl && !e.altKey) addRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [searchOpen]);

  if (s.error) {
    return (
      <main className="app">
        <h2>Nook could not start</h2>
        <p className="hint">{s.error}</p>
        <p className="hint">If you opened this in a plain browser, run <code>npm run tauri dev</code> instead.</p>
      </main>
    );
  }
  if (!s.ready) return <main className="app"><div className="empty">Loading…</div></main>;

  if (s.mode === "mini") {
    return (
      <>
        <MiniBar />
        <Toast />
      </>
    );
  }

  const v = s.view;
  const listName = v.kind === "list" ? s.lists.find((l) => l.id === v.listId)?.name ?? "List" : TITLES[v.kind];
  const isMain = ["today", "inbox", "upcoming", "done", "list"].includes(v.kind);
  const dateLabel = new Date(now).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });

  return (
    <main className="app">
      <header data-tauri-drag-region>
        {isMain ? <h1 data-tauri-drag-region>{listName}</h1> : (
          <button className="link back" onClick={() => s.setView({ kind: "today" })}>← {TITLES[v.kind]}</button>
        )}
        <span className="date" data-tauri-drag-region>{dateLabel}</span>
        <div className="hbtns">
          <button className="icon" title="Search (Ctrl+F)" aria-label="Search" onClick={() => setSearchOpen(!searchOpen)}>⌕</button>
          <button className="icon" title="Command palette (Ctrl+K)" aria-label="Command palette" onClick={() => s.setPalette(true)}>⌘</button>
          <button className="icon" title="Stats" aria-label="Stats" onClick={() => s.setView({ kind: "stats" })}>▤</button>
          <button className={`icon ${s.mode === "pinned" ? "on" : ""}`} title={s.mode === "pinned" ? "Unpin" : "Pin on top"} aria-label="Pin window" aria-pressed={s.mode === "pinned"} onClick={() => void s.setMode(s.mode === "pinned" ? "popup" : "pinned")}>⊙</button>
          <button className="icon" title="Mini bar" aria-label="Mini bar" onClick={() => void s.setMode("mini")}>▁</button>
          <button className="icon" title="Settings" aria-label="Settings" onClick={() => s.setView({ kind: "settings" })}>⚙</button>
        </div>
      </header>

      <Reminders />

      {isMain && (
        <>
          <Nav />
          {searchOpen ? (
            <div className="quickadd">
              <input
                className="add"
                aria-label="Search tasks"
                autoFocus
                value={s.query}
                placeholder="Search…  tag:work due:today priority:high is:done list:name"
                onChange={(e) => s.setQuery(e.target.value)}
              />
            </div>
          ) : (
            v.kind !== "done" && <QuickAdd ref={addRef} />
          )}
          <TaskList />
        </>
      )}
      {v.kind === "planner" && <Planner />}
      {v.kind === "wrapup" && <WrapUp />}
      {v.kind === "stats" && <Stats />}
      {v.kind === "settings" && <Settings />}

      <FocusBar />
      <div className="hint foot">{s.settings.hotkey} to toggle · Esc to hide · Ctrl+K palette</div>
      {s.paletteOpen && <Palette />}
      <Toast />
    </main>
  );
}
