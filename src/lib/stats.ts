import type { FocusSession, Task } from "./types";
import { addDays, dayKey, startOfDay } from "./dates";

export function completionsByDay(tasks: Task[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const t of tasks) {
    if (t.status === "done" && t.completedAt !== null) {
      const k = dayKey(t.completedAt);
      m.set(k, (m.get(k) ?? 0) + 1);
    }
  }
  return m;
}

export function focusMinutesByDay(sessions: FocusSession[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const s of sessions) {
    if (!s.completed) continue;
    const k = dayKey(s.startedAt);
    m.set(k, (m.get(k) ?? 0) + Math.round(s.durationSec / 60));
  }
  return m;
}

/** Consecutive days with at least one completion. Today may still be empty. */
export function currentStreak(counts: Map<string, number>, now: number): number {
  let day = startOfDay(now);
  if (!counts.get(dayKey(day))) day = addDays(day, -1);
  let streak = 0;
  while ((counts.get(dayKey(day)) ?? 0) > 0) {
    streak++;
    day = addDays(day, -1);
  }
  return streak;
}

export interface HeatCell {
  key: string;
  count: number;
  level: 0 | 1 | 2 | 3 | 4;
}

/** A week-aligned grid (columns = weeks, rows Mon..Sun) of the last `weeks` weeks. */
export function heatmap(counts: Map<string, number>, weeks: number, now: number): HeatCell[][] {
  const today = startOfDay(now);
  const mondayOffset = (today.getDay() + 6) % 7;
  const firstMonday = addDays(today, -mondayOffset - (weeks - 1) * 7);
  const max = Math.max(1, ...counts.values());
  const cols: HeatCell[][] = [];
  for (let w = 0; w < weeks; w++) {
    const col: HeatCell[] = [];
    for (let d = 0; d < 7; d++) {
      const date = addDays(firstMonday, w * 7 + d);
      const key = dayKey(date);
      const count = date.getTime() > today.getTime() ? 0 : (counts.get(key) ?? 0);
      const level = count === 0 ? 0 : (Math.min(4, Math.ceil((count / max) * 4)) as 1 | 2 | 3 | 4);
      col.push({ key, count, level });
    }
    cols.push(col);
  }
  return cols;
}

export function insight(streak: number, doneThisWeek: number): string {
  if (streak >= 7) return `${streak} days in a row. Nicely steady.`;
  if (streak >= 2) return `${streak}-day streak. Keep it gentle.`;
  if (doneThisWeek > 0) return `${doneThisWeek} done this week. Every one counts.`;
  return "A fresh start is always available.";
}
