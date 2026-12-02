import { create } from "zustand";
import type { Db } from "./lib/db";
import { openTauriDb } from "./lib/db";
import * as repo from "./lib/repo";
import type { FocusSession, Priority, Settings, Task, TaskList } from "./lib/types";
import { parseCapture } from "./lib/parser";
import { addDays, dayKey, endOfDay, startOfDay, HOUR, MINUTE } from "./lib/dates";
import { planCandidates, todaysTop3, wrapUp } from "./lib/planner";
import { applyTheme } from "./lib/themes";
import { chime, confetti } from "./lib/effects";
import { native, notify, revealPath, setAutostart } from "./lib/native";

export type View =
  | { kind: "today" }
  | { kind: "upcoming" }
  | { kind: "inbox" }
  | { kind: "done" }
  | { kind: "list"; listId: number }
  | { kind: "stats" }
  | { kind: "settings" }
  | { kind: "planner" }
  | { kind: "wrapup" };

export type Mode = "popup" | "pinned" | "mini";

export interface FocusState {
  taskId: number | null;
  kind: "focus" | "break";
  startedAt: number;
  endsAt: number;
  durationSec: number;
}

interface UndoEntry {
  label: string;
  run: () => Promise<void>;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: "system",
  accent: "",
  hotkey: "Ctrl+Alt+Space",
  side: "right",
  mode: "popup",
  opacity: "1",
  ritual: "on",
  wrapup_hour: "18",
  focus_min: "25",
  break_min: "5",
  sound: "on",
  confetti: "on",
  last_planned: "",
  last_wrapup: "",
  last_backup: "",
};

const SIZES: Record<Mode, [number, number]> = { popup: [380, 520], pinned: [380, 520], mini: [380, 48] };

let db: Db | null = null;
const getDb = (): Db => {
  if (!db) throw new Error("database not ready");
  return db;
};

interface State {
  ready: boolean;
  error: string | null;
  lists: TaskList[];
  tasks: Task[];
  focusSessions: FocusSession[];
  focusSeconds: Map<number, number>;
  settings: Settings;
  view: View;
  mode: Mode;
  query: string;
  cursorId: number | null;
  selected: Set<number>;
  expandedId: number | null;
  editingId: number | null;
  paletteOpen: boolean;
  focus: FocusState | null;
  reminders: Task[];
  toastMsg: string | null;
  undoStack: UndoEntry[];
  clickThrough: boolean;

  init: () => Promise<void>;
  reload: () => Promise<void>;
  setView: (v: View) => void;
  setQuery: (q: string) => void;
  setCursor: (id: number | null) => void;
  setExpanded: (id: number | null) => void;
  setEditing: (id: number | null) => void;
  setPalette: (open: boolean) => void;
  toast: (msg: string) => void;

  addFromText: (text: string) => Promise<void>;
  toggleDone: (id: number) => Promise<void>;
  remove: (id: number) => Promise<void>;
  patch: (id: number, p: repo.TaskPatch, undoLabel?: string) => Promise<void>;
  setTags: (id: number, tags: string[]) => Promise<void>;
  setTop3: (id: number, on: boolean) => Promise<void>;
  addSub: (taskId: number, title: string) => Promise<void>;
  toggleSub: (id: number, done: boolean) => Promise<void>;
  removeSub: (id: number) => Promise<void>;
  reorder: (id: number, sort: number) => Promise<void>;
  select: (id: number, additive: boolean) => void;
  clearSelection: () => void;
  bulk: (op: "done" | "delete" | { priority: Priority } | { list: number | null }) => Promise<void>;
  undo: () => Promise<void>;

  addList: (name: string, color: string) => Promise<number>;
  renameList: (id: number, name: string, color: string) => Promise<void>;
  removeList: (id: number) => Promise<void>;

  setSetting: (key: string, value: string) => Promise<void>;
  setMode: (m: Mode) => Promise<void>;
  toggleClickThrough: () => Promise<void>;

  checkReminders: () => Promise<number | null>;
  dismissReminder: (id: number) => void;
  snooze: (id: number, minutes: number | "tomorrow") => Promise<void>;

  startFocus: (taskId: number | null, kind?: "focus" | "break") => void;
  stopFocus: (completed: boolean) => Promise<void>;

  planDay: (ids: number[]) => Promise<void>;
  skipRitual: (which: "planner" | "wrapup") => Promise<void>;
  rollOver: (ids: number[]) => Promise<void>;
  maybeRitual: () => void;

  doBackup: (force?: boolean) => Promise<void>;
  exportData: (format: "json" | "md") => Promise<void>;
}

export const useStore = create<State>((set, get) => {
  const refresh = async () => {
    const d = getDb();
    const snap = await repo.loadSnapshot(d);
    const [focusSessions, focusSeconds] = await Promise.all([repo.listFocus(d), repo.focusSecondsByTask(d)]);
    set({ lists: snap.lists, tasks: snap.tasks, focusSessions, focusSeconds });
  };

  const pushUndo = (label: string, run: () => Promise<void>) =>
    set((s) => ({ undoStack: [...s.undoStack.slice(-19), { label, run }] }));

  const find = (id: number) => get().tasks.find((t) => t.id === id);
  const on = (key: string) => get().settings[key] === "on";

  const applySettings = async (s: Settings) => {
    applyTheme(s.theme, s.accent);
    await native.setOpacity(Number(s.opacity) || 1).catch(() => undefined);
  };

  return {
    ready: false,
    error: null,
    lists: [],
    tasks: [],
    focusSessions: [],
    focusSeconds: new Map(),
    settings: DEFAULT_SETTINGS,
    view: { kind: "today" },
    mode: "popup",
    query: "",
    cursorId: null,
    selected: new Set(),
    expandedId: null,
    editingId: null,
    paletteOpen: false,
    focus: null,
    reminders: [],
    toastMsg: null,
    undoStack: [],
    clickThrough: false,

    init: async () => {
      try {
        db = await openTauriDb();
        const saved = await repo.getSettings(db);
        const settings = { ...DEFAULT_SETTINGS, ...saved };
        set({ settings, mode: settings.mode as Mode });
        await refresh();
        await applySettings(settings);
        await native.setSide(settings.side as "left" | "right").catch(() => undefined);
        await native.setHotkey(settings.hotkey).catch(() => get().toast("Could not register hotkey " + settings.hotkey));
        const mode = settings.mode as Mode;
        if (mode !== "popup") {
          await native.setSticky(true);
          await native.setSize(...SIZES[mode]);
        }
        set({ ready: true });
        void get().doBackup();
        get().maybeRitual();
      } catch (e) {
        set({ error: String(e) });
      }
    },

    reload: refresh,
    setView: (view) => set({ view, query: "", selected: new Set(), expandedId: null, editingId: null }),
    setQuery: (query) => set({ query }),
    setCursor: (cursorId) => set({ cursorId }),
    setExpanded: (expandedId) => set({ expandedId }),
    setEditing: (editingId) => set({ editingId }),
    setPalette: (paletteOpen) => set({ paletteOpen }),
    toast: (toastMsg) => {
      set({ toastMsg });
      setTimeout(() => get().toastMsg === toastMsg && set({ toastMsg: null }), 2600);
    },

    addFromText: async (text) => {
      const p = parseCapture(text);
      if (!p.title) return;
      const d = getDb();
      const view = get().view;
      let listId: number | null = view.kind === "list" ? view.listId : null;
      if (p.list) {
        const existing = get().lists.find((l) => l.name.toLowerCase() === p.list!.toLowerCase());
        listId = existing ? existing.id : await repo.addList(d, p.list, "#4f6bed");
      }
      const id = await repo.addTask(d, {
        title: p.title, listId, priority: p.priority, dueAt: p.dueAt, dueHasTime: p.dueHasTime,
        recurrence: p.recurrence, tags: p.tags,
      });
      if (view.kind === "today" && p.dueAt === null) {
        // quick captures made on the Today view belong to today
        await repo.updateTask(d, id, { dueAt: startOfDay(Date.now()).getTime(), dueHasTime: false });
      }
      pushUndo("add", async () => repo.deleteTask(d, id));
      await refresh();
      set({ cursorId: id });
    },

    toggleDone: async (id) => {
      const t = find(id);
      if (!t) return;
      const d = getDb();
      const done = t.status !== "done";
      const spawned = await repo.setDone(d, t, done);
      pushUndo(done ? "complete" : "reopen", async () => {
        await repo.setDone(d, { ...t, status: done ? "todo" : "done" } as Task, !done);
        if (spawned) await repo.deleteTask(d, spawned);
      });
      if (done) {
        if (get().focus?.taskId === id) await get().stopFocus(false);
        if (t.isTop3) {
          if (on("sound")) chime();
          if (on("confetti")) confetti();
        }
      }
      await refresh();
    },

    remove: async (id) => {
      const t = find(id);
      if (!t) return;
      const d = getDb();
      await repo.deleteTask(d, id);
      pushUndo("delete", async () => repo.restoreTask(d, t));
      if (get().focus?.taskId === id) set({ focus: null });
      set((s) => ({ expandedId: s.expandedId === id ? null : s.expandedId, selected: new Set([...s.selected].filter((x) => x !== id)) }));
      await refresh();
      get().toast("Task deleted · Ctrl+Z to undo");
    },

    patch: async (id, p, undoLabel = "edit") => {
      const t = find(id);
      if (!t) return;
      const d = getDb();
      const before: repo.TaskPatch = {};
      for (const k of Object.keys(p) as (keyof repo.TaskPatch)[]) (before as Record<string, unknown>)[k] = t[k];
      await repo.updateTask(d, id, p);
      pushUndo(undoLabel, async () => repo.updateTask(d, id, before));
      await refresh();
    },

    setTags: async (id, tags) => {
      const t = find(id);
      if (!t) return;
      const d = getDb();
      await repo.setTaskTags(d, id, tags);
      pushUndo("tags", async () => repo.setTaskTags(d, id, t.tags));
      await refresh();
    },

    setTop3: async (id, on_) => {
      const t = find(id);
      if (!t) return;
      const key = dayKey(Date.now());
      if (on_ && todaysTop3(get().tasks, Date.now()).filter((x) => x.id !== id).length >= 3) {
        get().toast("Top 3 is full");
        return;
      }
      const d = getDb();
      await repo.setTop3(d, id, on_, key);
      pushUndo("top3", async () => repo.setTop3(d, id, t.isTop3, t.top3Date ?? key));
      await refresh();
    },

    addSub: async (taskId, title) => {
      if (!title.trim()) return;
      await repo.addSubtask(getDb(), taskId, title.trim());
      await refresh();
    },
    toggleSub: async (id, done) => {
      await repo.setSubtaskDone(getDb(), id, done);
      await refresh();
    },
    removeSub: async (id) => {
      await repo.deleteSubtask(getDb(), id);
      await refresh();
    },

    reorder: async (id, sort) => {
      await repo.updateTask(getDb(), id, { sort });
      await refresh();
    },

    select: (id, additive) =>
      set((s) => {
        const next = new Set(additive ? s.selected : []);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return { selected: next };
      }),
    clearSelection: () => set({ selected: new Set() }),

    bulk: async (op) => {
      const ids = [...get().selected];
      if (ids.length === 0) return;
      const d = getDb();
      const snapshot = ids.map(find).filter((t): t is Task => !!t);
      for (const t of snapshot) {
        if (op === "done") await repo.setDone(d, t, true);
        else if (op === "delete") await repo.deleteTask(d, t.id);
        else if ("priority" in op) await repo.updateTask(d, t.id, { priority: op.priority });
        else await repo.updateTask(d, t.id, { listId: op.list });
      }
      pushUndo("bulk", async () => {
        for (const t of snapshot) await repo.restoreTask(d, t);
      });
      set({ selected: new Set() });
      await refresh();
      get().toast(`${snapshot.length} tasks updated · Ctrl+Z to undo`);
    },

    undo: async () => {
      const entry = get().undoStack[get().undoStack.length - 1];
      if (!entry) {
        get().toast("Nothing to undo");
        return;
      }
      set((s) => ({ undoStack: s.undoStack.slice(0, -1) }));
      await entry.run();
      await refresh();
      get().toast(`Undid ${entry.label}`);
    },

    addList: async (name, color) => {
      const id = await repo.addList(getDb(), name.trim(), color);
      await refresh();
      return id;
    },
    renameList: async (id, name, color) => {
      await repo.updateList(getDb(), id, { name: name.trim(), color });
      await refresh();
    },
    removeList: async (id) => {
      await repo.deleteList(getDb(), id);
      const v = get().view;
      if (v.kind === "list" && v.listId === id) set({ view: { kind: "inbox" } });
      await refresh();
    },

    setSetting: async (key, value) => {
      const settings = { ...get().settings, [key]: value };
      set({ settings });
      await repo.setSetting(getDb(), key, value);
      if (key === "theme" || key === "accent") applyTheme(settings.theme, settings.accent);
      if (key === "opacity") await native.setOpacity(Number(value) || 1).catch(() => undefined);
      if (key === "side") await native.setSide(value as "left" | "right").catch(() => undefined);
      if (key === "hotkey") {
        try {
          await native.setHotkey(value);
          get().toast("Hotkey set to " + value);
        } catch {
          get().toast("Invalid or unavailable hotkey");
        }
      }
    },

    setMode: async (mode) => {
      set({ mode });
      await repo.setSetting(getDb(), "mode", mode);
      set((s) => ({ settings: { ...s.settings, mode } }));
      await native.setSticky(mode !== "popup");
      await native.setSize(...SIZES[mode]);
    },

    toggleClickThrough: async () => {
      const next = !get().clickThrough;
      set({ clickThrough: next });
      await native.setClickThrough(next);
      get().toast(next ? "Click-through on (toggle from the tray menu)" : "Click-through off");
    },

    // ---------------------------------------------------------- reminders
    checkReminders: async () => {
      if (!db) return null;
      const now = Date.now();
      const due = await repo.dueReminders(db, now);
      for (const t of due) {
        await repo.markReminded(db, t.id);
        void notify("Reminder", t.title);
      }
      if (due.length > 0) {
        set((s) => ({ reminders: [...s.reminders, ...due.filter((t) => !s.reminders.some((r) => r.id === t.id))] }));
        await native.showWindow();
        if (on("sound")) chime();
      }
      return repo.nextReminderAt(db);
    },
    dismissReminder: (id) => set((s) => ({ reminders: s.reminders.filter((t) => t.id !== id) })),
    snooze: async (id, minutes) => {
      const now = Date.now();
      const until = minutes === "tomorrow"
        ? startOfDay(addDays(now, 1)).getTime() + 9 * HOUR
        : now + minutes * MINUTE;
      await repo.snoozeTask(getDb(), id, until);
      get().dismissReminder(id);
      await refresh();
      get().toast(minutes === "tomorrow" ? "Snoozed until tomorrow 9:00" : `Snoozed ${minutes} min`);
    },

    // -------------------------------------------------------------- focus
    startFocus: (taskId, kind = "focus") => {
      const mins = Number(get().settings[kind === "focus" ? "focus_min" : "break_min"]) || (kind === "focus" ? 25 : 5);
      const now = Date.now();
      set({ focus: { taskId, kind, startedAt: now, endsAt: now + mins * MINUTE, durationSec: mins * 60 } });
    },
    stopFocus: async (completed) => {
      const f = get().focus;
      if (!f) return;
      set({ focus: null });
      const elapsed = Math.round((Math.min(Date.now(), f.endsAt) - f.startedAt) / 1000);
      if (f.kind === "focus" && (completed || elapsed >= 60)) {
        await repo.logFocus(getDb(), { taskId: f.taskId, startedAt: f.startedAt, durationSec: completed ? f.durationSec : elapsed, completed });
        await refresh();
      }
      if (completed) {
        void notify(f.kind === "focus" ? "Focus complete" : "Break over", f.kind === "focus" ? "Nice work. Take a short break." : "Ready for the next round?");
        if (on("sound")) chime();
        await native.showWindow();
        get().toast(f.kind === "focus" ? "Focus session complete" : "Break over");
      }
    },

    // ------------------------------------------------------------ rituals
    planDay: async (ids) => {
      const d = getDb();
      const key = dayKey(Date.now());
      for (const t of todaysTop3(get().tasks, Date.now())) await repo.setTop3(d, t.id, false, key);
      for (const id of ids.slice(0, 3)) await repo.setTop3(d, id, true, key);
      await repo.setSetting(d, "last_planned", key);
      set((s) => ({ settings: { ...s.settings, last_planned: key }, view: { kind: "today" } }));
      await refresh();
    },
    skipRitual: async (which) => {
      const key = dayKey(Date.now());
      const name = which === "planner" ? "last_planned" : "last_wrapup";
      await repo.setSetting(getDb(), name, key);
      set((s) => ({ settings: { ...s.settings, [name]: key }, view: { kind: "today" } }));
    },
    rollOver: async (ids) => {
      const d = getDb();
      const key = dayKey(Date.now());
      const tomorrow = startOfDay(addDays(Date.now(), 1)).getTime();
      for (const id of ids) {
        const t = find(id);
        if (!t) continue;
        await repo.setTop3(d, id, false, key);
        if (t.dueAt === null || t.dueAt < tomorrow) {
          const due = t.dueHasTime && t.dueAt !== null ? addDays(t.dueAt, 1).getTime() : tomorrow;
          await repo.updateTask(d, id, { dueAt: due, dueHasTime: t.dueHasTime });
        }
      }
      await repo.setSetting(d, "last_wrapup", key);
      set((s) => ({ settings: { ...s.settings, last_wrapup: key }, view: { kind: "today" } }));
      await refresh();
    },
    maybeRitual: () => {
      const { settings, tasks, ready, view } = get();
      if (!ready || settings.ritual !== "on" || view.kind === "planner" || view.kind === "wrapup") return;
      const now = Date.now();
      const key = dayKey(now);
      const hour = new Date(now).getHours();
      const wrapHour = Number(settings.wrapup_hour) || 18;
      if (hour >= wrapHour) {
        const w = wrapUp(tasks, now);
        if (settings.last_wrapup !== key && (w.doneToday > 0 || w.leftover.length > 0)) {
          set({ view: { kind: "wrapup" } });
          return;
        }
      }
      if (hour >= 5 && hour < wrapHour && settings.last_planned !== key && planCandidates(tasks, now).length > 0) {
        set({ view: { kind: "planner" } });
      }
    },

    // ------------------------------------------------------ data safety
    doBackup: async (force = false) => {
      const key = dayKey(Date.now());
      if (!force && get().settings.last_backup === key) return;
      try {
        const path = await native.prepareBackup(key);
        if (!path) return; // not running in Tauri
        await getDb().execute("VACUUM INTO ?", [path]);
        await repo.setSetting(getDb(), "last_backup", key);
        set((s) => ({ settings: { ...s.settings, last_backup: key } }));
        if (force) get().toast("Backup saved");
      } catch (e) {
        console.warn("nook: backup failed", e);
        if (force) get().toast("Backup failed");
      }
    },
    exportData: async (format) => {
      const data = await repo.exportAll(getDb());
      const stamp = dayKey(Date.now());
      const body = format === "json" ? JSON.stringify(data, null, 2) : repo.exportMarkdown(data);
      const path = await native.writeExport(`nook-${stamp}.${format}`, body);
      if (path) {
        get().toast("Exported");
        void revealPath(path);
      }
    },
  };
});

// helpers shared by views --------------------------------------------------
export function tasksForView(view: View, tasks: Task[], now: number): Task[] {
  const end = endOfDay(now).getTime();
  const todo = tasks.filter((t) => t.status === "todo");
  switch (view.kind) {
    case "today": {
      const key = dayKey(now);
      return todo.filter((t) => (t.dueAt !== null && t.dueAt <= end) || (t.isTop3 && t.top3Date === key));
    }
    case "upcoming":
      return todo.filter((t) => t.dueAt !== null && t.dueAt > end).sort((a, b) => a.dueAt! - b.dueAt!);
    case "inbox":
      return todo.filter((t) => t.listId === null);
    case "list":
      return todo.filter((t) => t.listId === view.listId);
    case "done":
      return tasks.filter((t) => t.status === "done").sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0));
    default:
      return [];
  }
}

export { setAutostart };
