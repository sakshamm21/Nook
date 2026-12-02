import type { Db } from "./db";
import type { FocusSession, NewTask, Priority, Settings, Subtask, Task, TaskList } from "./types";
import { nextOccurrence } from "./recurrence";

interface TaskRow {
  id: number; title: string; notes_md: string; list_id: number | null; status: Task["status"];
  priority: number; due_at: number | null; due_has_time: number; remind_at: number | null;
  reminded: number; recurrence: string | null; is_top3: number; top3_date: string | null;
  sort: number; created_at: number; completed_at: number | null; updated_at: number;
}

const bool = (n: number) => n !== 0;

function mapTask(r: TaskRow, tags: string[], subtasks: Subtask[]): Task {
  return {
    id: r.id, title: r.title, notes: r.notes_md, listId: r.list_id, status: r.status,
    priority: r.priority as Priority, dueAt: r.due_at, dueHasTime: bool(r.due_has_time),
    remindAt: r.remind_at, reminded: bool(r.reminded), recurrence: r.recurrence,
    isTop3: bool(r.is_top3), top3Date: r.top3_date, sort: r.sort, createdAt: r.created_at,
    completedAt: r.completed_at, updatedAt: r.updated_at, tags, subtasks,
  };
}

export interface Snapshot {
  lists: TaskList[];
  tasks: Task[];
}

export async function loadSnapshot(db: Db): Promise<Snapshot> {
  const lists = await db.select<TaskList>(
    "SELECT id, name, color, icon, sort FROM lists WHERE archived = 0 ORDER BY sort, id",
  );
  const rows = await db.select<TaskRow>("SELECT * FROM tasks WHERE status != 'dropped' ORDER BY sort, id");
  const tagRows = await db.select<{ task_id: number; name: string }>(
    "SELECT tt.task_id, t.name FROM task_tags tt JOIN tags t ON t.id = tt.tag_id ORDER BY t.name",
  );
  const subRows = await db.select<{ id: number; task_id: number; title: string; done: number; sort: number }>(
    "SELECT * FROM subtasks ORDER BY sort, id",
  );
  const tagMap = new Map<number, string[]>();
  for (const r of tagRows) (tagMap.get(r.task_id) ?? tagMap.set(r.task_id, []).get(r.task_id)!).push(r.name);
  const subMap = new Map<number, Subtask[]>();
  for (const r of subRows) {
    const s: Subtask = { id: r.id, taskId: r.task_id, title: r.title, done: bool(r.done), sort: r.sort };
    (subMap.get(r.task_id) ?? subMap.set(r.task_id, []).get(r.task_id)!).push(s);
  }
  return { lists, tasks: rows.map((r) => mapTask(r, tagMap.get(r.id) ?? [], subMap.get(r.id) ?? [])) };
}

// ------------------------------------------------------------------ tags

export async function setTaskTags(db: Db, taskId: number, names: string[]): Promise<void> {
  await db.execute("DELETE FROM task_tags WHERE task_id = ?", [taskId]);
  for (const raw of new Set(names.map((n) => n.trim().toLowerCase()).filter(Boolean))) {
    await db.execute("INSERT OR IGNORE INTO tags (name) VALUES (?)", [raw]);
    const [tag] = await db.select<{ id: number }>("SELECT id FROM tags WHERE name = ?", [raw]);
    await db.execute("INSERT OR IGNORE INTO task_tags (task_id, tag_id) VALUES (?, ?)", [taskId, tag.id]);
  }
  await db.execute("DELETE FROM tags WHERE id NOT IN (SELECT tag_id FROM task_tags)");
}

// ----------------------------------------------------------------- tasks

export async function addTask(db: Db, input: NewTask, now: number = Date.now()): Promise<number> {
  const r = await db.execute(
    `INSERT INTO tasks (title, notes_md, list_id, priority, due_at, due_has_time, remind_at, recurrence,
                        sort, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      input.title, input.notes ?? "", input.listId ?? null, input.priority ?? 0,
      input.dueAt ?? null, input.dueHasTime ? 1 : 0,
      input.remindAt ?? (input.dueHasTime ? (input.dueAt ?? null) : null),
      input.recurrence ?? null, now, now, now,
    ],
  );
  if (input.tags?.length) await setTaskTags(db, r.lastInsertId, input.tags);
  return r.lastInsertId;
}

export type TaskPatch = Partial<Pick<Task,
  "title" | "notes" | "listId" | "priority" | "dueAt" | "dueHasTime" | "remindAt" | "recurrence" | "sort"
>>;

const COLUMN: Record<keyof TaskPatch, string> = {
  title: "title", notes: "notes_md", listId: "list_id", priority: "priority", dueAt: "due_at",
  dueHasTime: "due_has_time", remindAt: "remind_at", recurrence: "recurrence", sort: "sort",
};

export async function updateTask(db: Db, id: number, patch: TaskPatch, now: number = Date.now()): Promise<void> {
  const sets: string[] = [];
  const params: unknown[] = [];
  for (const key of Object.keys(patch) as (keyof TaskPatch)[]) {
    sets.push(`${COLUMN[key]} = ?`);
    const v = patch[key];
    params.push(typeof v === "boolean" ? (v ? 1 : 0) : v);
  }
  // moving the due date or reminder re-arms the reminder
  if ("dueAt" in patch || "remindAt" in patch) sets.push("reminded = 0");
  if (sets.length === 0) return;
  sets.push("updated_at = ?");
  params.push(now, id);
  await db.execute(`UPDATE tasks SET ${sets.join(", ")} WHERE id = ?`, params);
}

export async function deleteTask(db: Db, id: number): Promise<void> {
  await db.execute("DELETE FROM tasks WHERE id = ?", [id]);
  await db.execute("DELETE FROM tags WHERE id NOT IN (SELECT tag_id FROM task_tags)");
}

/** Re-inserts a previously deleted task with its original id (used for undo). */
export async function restoreTask(db: Db, t: Task): Promise<void> {
  await db.execute(
    `INSERT OR REPLACE INTO tasks (id, title, notes_md, list_id, status, priority, due_at, due_has_time, remind_at,
       reminded, recurrence, is_top3, top3_date, sort, created_at, completed_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [t.id, t.title, t.notes, t.listId, t.status, t.priority, t.dueAt, t.dueHasTime ? 1 : 0, t.remindAt,
     t.reminded ? 1 : 0, t.recurrence, t.isTop3 ? 1 : 0, t.top3Date, t.sort, t.createdAt, t.completedAt, t.updatedAt],
  );
  await setTaskTags(db, t.id, t.tags);
  for (const s of t.subtasks) {
    await db.execute("INSERT OR REPLACE INTO subtasks (id, task_id, title, done, sort) VALUES (?, ?, ?, ?, ?)",
      [s.id, t.id, s.title, s.done ? 1 : 0, s.sort]);
  }
}

/**
 * Marks a task done/undone. Completing a recurring task spawns the next
 * occurrence and returns its id.
 */
export async function setDone(db: Db, task: Task, done: boolean, now: number = Date.now()): Promise<number | null> {
  if (!done) {
    await db.execute("UPDATE tasks SET status = 'todo', completed_at = NULL, updated_at = ? WHERE id = ?", [now, task.id]);
    return null;
  }
  await db.execute("UPDATE tasks SET status = 'done', completed_at = ?, updated_at = ? WHERE id = ?", [now, now, task.id]);
  if (!task.recurrence || task.dueAt === null) return null;
  const nextDue = nextOccurrence(task.recurrence, task.dueAt, now);
  const reminderOffset = task.remindAt !== null ? task.remindAt - task.dueAt : null;
  const id = await addTask(db, {
    title: task.title, notes: task.notes, listId: task.listId, priority: task.priority,
    dueAt: nextDue, dueHasTime: task.dueHasTime,
    remindAt: reminderOffset !== null ? nextDue + reminderOffset : null,
    recurrence: task.recurrence, tags: task.tags,
  }, now);
  for (const s of task.subtasks) {
    await db.execute("INSERT INTO subtasks (task_id, title, done, sort) VALUES (?, ?, 0, ?)", [id, s.title, s.sort]);
  }
  return id;
}

export async function setTop3(db: Db, id: number, on: boolean, dayKeyStr: string): Promise<void> {
  await db.execute("UPDATE tasks SET is_top3 = ?, top3_date = ? WHERE id = ?", [on ? 1 : 0, on ? dayKeyStr : null, id]);
}

// -------------------------------------------------------------- subtasks

export async function addSubtask(db: Db, taskId: number, title: string): Promise<number> {
  const r = await db.execute(
    "INSERT INTO subtasks (task_id, title, sort) VALUES (?, ?, COALESCE((SELECT MAX(sort) + 1 FROM subtasks WHERE task_id = ?), 0))",
    [taskId, title, taskId],
  );
  return r.lastInsertId;
}
export async function setSubtaskDone(db: Db, id: number, done: boolean): Promise<void> {
  await db.execute("UPDATE subtasks SET done = ? WHERE id = ?", [done ? 1 : 0, id]);
}
export async function deleteSubtask(db: Db, id: number): Promise<void> {
  await db.execute("DELETE FROM subtasks WHERE id = ?", [id]);
}

// ----------------------------------------------------------------- lists

export async function addList(db: Db, name: string, color: string, icon = ""): Promise<number> {
  const r = await db.execute(
    "INSERT INTO lists (name, color, icon, sort) VALUES (?, ?, ?, COALESCE((SELECT MAX(sort) + 1 FROM lists), 0))",
    [name, color, icon],
  );
  return r.lastInsertId;
}
export async function updateList(db: Db, id: number, patch: Partial<Pick<TaskList, "name" | "color" | "icon">>): Promise<void> {
  const keys = Object.keys(patch) as (keyof typeof patch)[];
  if (keys.length === 0) return;
  await db.execute(`UPDATE lists SET ${keys.map((k) => `${k} = ?`).join(", ")} WHERE id = ?`, [...keys.map((k) => patch[k]), id]);
}
export async function deleteList(db: Db, id: number): Promise<void> {
  await db.execute("DELETE FROM lists WHERE id = ?", [id]); // tasks fall back to the Inbox
}

// -------------------------------------------------------------- reminders

export async function dueReminders(db: Db, now: number): Promise<Task[]> {
  const snap = await db.select<{ id: number }>(
    "SELECT id FROM tasks WHERE status = 'todo' AND reminded = 0 AND remind_at IS NOT NULL AND remind_at <= ?",
    [now],
  );
  if (snap.length === 0) return [];
  const all = await loadSnapshot(db);
  const ids = new Set(snap.map((r) => r.id));
  return all.tasks.filter((t) => ids.has(t.id));
}
export async function markReminded(db: Db, id: number): Promise<void> {
  await db.execute("UPDATE tasks SET reminded = 1 WHERE id = ?", [id]);
}
export async function snoozeTask(db: Db, id: number, until: number): Promise<void> {
  await db.execute("UPDATE tasks SET remind_at = ?, reminded = 0 WHERE id = ?", [until, id]);
}
export async function nextReminderAt(db: Db): Promise<number | null> {
  const [r] = await db.select<{ t: number | null }>(
    "SELECT MIN(remind_at) AS t FROM tasks WHERE status = 'todo' AND reminded = 0 AND remind_at IS NOT NULL",
  );
  return r?.t ?? null;
}

// --------------------------------------------------------------- settings

export async function getSettings(db: Db): Promise<Settings> {
  const rows = await db.select<{ key: string; value: string }>("SELECT key, value FROM settings");
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}
export async function setSetting(db: Db, key: string, value: string): Promise<void> {
  await db.execute("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", [key, value]);
}

// ------------------------------------------------------------------ focus

export async function logFocus(db: Db, s: Omit<FocusSession, "id">): Promise<void> {
  await db.execute(
    "INSERT INTO focus_sessions (task_id, started_at, duration_sec, completed) VALUES (?, ?, ?, ?)",
    [s.taskId, s.startedAt, s.durationSec, s.completed ? 1 : 0],
  );
}
export async function listFocus(db: Db): Promise<FocusSession[]> {
  const rows = await db.select<{ id: number; task_id: number | null; started_at: number; duration_sec: number; completed: number }>(
    "SELECT * FROM focus_sessions ORDER BY started_at",
  );
  return rows.map((r) => ({ id: r.id, taskId: r.task_id, startedAt: r.started_at, durationSec: r.duration_sec, completed: bool(r.completed) }));
}
export async function focusSecondsByTask(db: Db): Promise<Map<number, number>> {
  const rows = await db.select<{ task_id: number; s: number }>(
    "SELECT task_id, SUM(duration_sec) AS s FROM focus_sessions WHERE task_id IS NOT NULL GROUP BY task_id",
  );
  return new Map(rows.map((r) => [r.task_id, r.s]));
}

// ----------------------------------------------------------------- export

export interface ExportData {
  version: 1;
  exportedAt: string;
  lists: TaskList[];
  tasks: Task[];
  focusSessions: FocusSession[];
}

export async function exportAll(db: Db, now: number = Date.now()): Promise<ExportData> {
  const snap = await loadSnapshot(db);
  return { version: 1, exportedAt: new Date(now).toISOString(), ...snap, focusSessions: await listFocus(db) };
}

export function exportMarkdown(data: ExportData): string {
  const lines = [`# Nook export (${data.exportedAt.slice(0, 10)})`, ""];
  const section = (title: string, tasks: Task[]) => {
    if (tasks.length === 0) return;
    lines.push(`## ${title}`, "");
    for (const t of tasks) {
      const due = t.dueAt !== null ? ` (due ${new Date(t.dueAt).toISOString().slice(0, 10)})` : "";
      const tags = t.tags.map((x) => ` #${x}`).join("");
      lines.push(`- [${t.status === "done" ? "x" : " "}] ${t.title}${due}${tags}`);
      for (const s of t.subtasks) lines.push(`  - [${s.done ? "x" : " "}] ${s.title}`);
    }
    lines.push("");
  };
  section("Inbox", data.tasks.filter((t) => t.listId === null));
  for (const l of data.lists) section(l.name, data.tasks.filter((t) => t.listId === l.id));
  return lines.join("\n");
}
