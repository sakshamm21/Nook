export const MINUTE = 60_000;
export const HOUR = 3_600_000;
export const DAY = 86_400_000;

export function startOfDay(d: Date | number): Date {
  const r = new Date(d);
  r.setHours(0, 0, 0, 0);
  return r;
}

export function endOfDay(d: Date | number): Date {
  const r = new Date(d);
  r.setHours(23, 59, 59, 999);
  return r;
}

export function addDays(d: Date | number, n: number): Date {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
}

/** Local calendar day as YYYY-MM-DD. */
export function dayKey(d: Date | number): string {
  const r = new Date(d);
  const m = String(r.getMonth() + 1).padStart(2, "0");
  const day = String(r.getDate()).padStart(2, "0");
  return `${r.getFullYear()}-${m}-${day}`;
}

const timeFmt = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const dateFmt = new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "short" });

/** Short human label for a due date, relative to `now`. */
export function formatDue(dueAt: number, hasTime: boolean, now: number = Date.now()): string {
  const today = startOfDay(now).getTime();
  const dueDay = startOfDay(dueAt).getTime();
  const diffDays = Math.round((dueDay - today) / DAY);
  let label: string;
  if (diffDays === 0) label = "Today";
  else if (diffDays === 1) label = "Tomorrow";
  else if (diffDays === -1) label = "Yesterday";
  else label = dateFmt.format(dueAt);
  return hasTime ? `${label} ${timeFmt.format(dueAt)}` : label;
}

export function isOverdue(dueAt: number | null, hasTime: boolean, now: number = Date.now()): boolean {
  if (dueAt === null) return false;
  return hasTime ? dueAt < now : dueAt < startOfDay(now).getTime();
}
