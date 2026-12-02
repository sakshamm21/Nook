import type { Task } from "./types";
import { DAY, HOUR, dayKey, endOfDay, startOfDay } from "./dates";

/** Higher = more worth doing right now. */
export function urgencyScore(task: Task, now: number): number {
  let score = task.priority * 10;
  if (task.isTop3 && task.top3Date === dayKey(now)) score += 15;
  if (task.dueAt !== null) {
    const today = startOfDay(now).getTime();
    if (task.dueHasTime && task.dueAt < now) score += 30;
    else if (!task.dueHasTime && task.dueAt < today) {
      score += 30 + Math.min(10, Math.round((today - task.dueAt) / DAY));
    } else if (task.dueAt <= endOfDay(now).getTime()) {
      score += task.dueHasTime && task.dueAt - now < 2 * HOUR ? 25 : 20;
    } else if (task.dueAt <= endOfDay(now + DAY).getTime()) {
      score += 8;
    }
  }
  return score;
}

/** The single task that best fits the moment, or null if nothing is open. */
export function pickNow(tasks: Task[], now: number): Task | null {
  let best: Task | null = null;
  let bestScore = -1;
  for (const t of tasks) {
    if (t.status !== "todo") continue;
    const s = urgencyScore(t, now);
    if (s > bestScore) {
      best = t;
      bestScore = s;
    }
  }
  return best;
}

/** Open tasks worth considering for today's Top 3, best first. */
export function planCandidates(tasks: Task[], now: number): Task[] {
  const end = endOfDay(now).getTime();
  return tasks
    .filter((t) => t.status === "todo" && ((t.dueAt !== null && t.dueAt <= end) || t.priority >= 2))
    .sort((a, b) => urgencyScore(b, now) - urgencyScore(a, now));
}

export function todaysTop3(tasks: Task[], now: number): Task[] {
  const key = dayKey(now);
  return tasks.filter((t) => t.isTop3 && t.top3Date === key);
}

export interface WrapUp {
  doneToday: number;
  leftover: Task[];
}

export function wrapUp(tasks: Task[], now: number): WrapUp {
  const key = dayKey(now);
  const doneToday = tasks.filter((t) => t.status === "done" && t.completedAt !== null && dayKey(t.completedAt) === key).length;
  const leftover = tasks.filter((t) => t.status === "todo" && t.isTop3 && t.top3Date === key);
  return { doneToday, leftover };
}
