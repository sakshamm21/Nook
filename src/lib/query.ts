import type { Task, TaskList } from "./types";
import { addDays, endOfDay, startOfDay } from "./dates";

export interface Query {
  text: string[];
  tag: string[];
  list: string[];
  due: string[];
  priority: string[];
  is: string[];
}

/** Parses "tag:work due:today priority:high is:done fix bug" into filters + free text. */
export function parseQuery(input: string): Query {
  const q: Query = { text: [], tag: [], list: [], due: [], priority: [], is: [] };
  for (const raw of input.trim().split(/\s+/)) {
    if (!raw) continue;
    const m = /^(tag|list|due|priority|p|is):(.+)$/i.exec(raw);
    if (!m) {
      q.text.push(raw.toLowerCase());
      continue;
    }
    const key = m[1].toLowerCase() === "p" ? "priority" : (m[1].toLowerCase() as keyof Query);
    q[key].push(m[2].toLowerCase());
  }
  return q;
}

export function hasFilters(q: Query): boolean {
  return q.tag.length + q.list.length + q.due.length + q.priority.length + q.is.length > 0;
}

const PRIORITY_NAMES: Record<string, number> = { none: 0, low: 1, med: 2, medium: 2, high: 3 };

export function matchesQuery(task: Task, q: Query, lists: TaskList[], now: number = Date.now()): boolean {
  for (const t of q.tag) if (!task.tags.some((x) => x.toLowerCase() === t)) return false;

  for (const l of q.list) {
    const list = lists.find((x) => x.id === task.listId);
    if (l === "inbox" ? task.listId !== null : !list || list.name.toLowerCase() !== l) return false;
  }

  for (const p of q.priority) {
    const want = PRIORITY_NAMES[p] ?? Number(p);
    if (task.priority !== want) return false;
  }

  for (const d of q.due) {
    const due = task.dueAt;
    const today = startOfDay(now).getTime();
    switch (d) {
      case "none":
        if (due !== null) return false;
        break;
      case "today":
        if (due === null || due < today || due > endOfDay(now).getTime()) return false;
        break;
      case "tomorrow": {
        const t0 = startOfDay(addDays(now, 1)).getTime();
        if (due === null || due < t0 || due > endOfDay(t0).getTime()) return false;
        break;
      }
      case "overdue":
        if (due === null || due >= today) return false;
        break;
      case "week":
        if (due === null || due < today || due > endOfDay(addDays(now, 6)).getTime()) return false;
        break;
      default:
        return false;
    }
  }

  for (const i of q.is) {
    switch (i) {
      case "done":
        if (task.status !== "done") return false;
        break;
      case "todo":
        if (task.status !== "todo") return false;
        break;
      case "top3":
        if (!task.isTop3) return false;
        break;
      case "recurring":
        if (!task.recurrence) return false;
        break;
      default:
        return false;
    }
  }

  if (q.text.length > 0) {
    const hay = `${task.title} ${task.notes} ${task.tags.join(" ")}`.toLowerCase();
    for (const w of q.text) if (!hay.includes(w)) return false;
  }
  return true;
}
