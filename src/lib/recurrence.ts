import { addDays } from "./dates";

export const RECURRENCE_LABELS: Record<string, string> = {
  daily: "Every day",
  weekdays: "Weekdays",
  weekly: "Every week",
  monthly: "Every month",
};

export function describeRecurrence(rule: string | null): string {
  if (!rule) return "";
  if (RECURRENCE_LABELS[rule]) return RECURRENCE_LABELS[rule];
  const m = /^every:(\d+)$/.exec(rule);
  return m ? `Every ${m[1]} days` : rule;
}

export function isValidRecurrence(rule: string): boolean {
  return rule in RECURRENCE_LABELS || /^every:[1-9]\d*$/.test(rule);
}

function addMonths(d: Date, n: number): Date {
  const r = new Date(d);
  const day = r.getDate();
  r.setDate(1);
  r.setMonth(r.getMonth() + n);
  const last = new Date(r.getFullYear(), r.getMonth() + 1, 0).getDate();
  r.setDate(Math.min(day, last));
  return r;
}

/** One step of the rule after `from`, keeping the time of day. */
export function stepOnce(rule: string, from: Date): Date {
  switch (rule) {
    case "daily":
      return addDays(from, 1);
    case "weekdays": {
      let r = addDays(from, 1);
      while (r.getDay() === 0 || r.getDay() === 6) r = addDays(r, 1);
      return r;
    }
    case "weekly":
      return addDays(from, 7);
    case "monthly":
      return addMonths(from, 1);
    default: {
      const m = /^every:(\d+)$/.exec(rule);
      if (!m) throw new Error(`Unknown recurrence rule: ${rule}`);
      return addDays(from, Math.max(1, Number(m[1])));
    }
  }
}

/** The first occurrence strictly after both `due` and `now`. */
export function nextOccurrence(rule: string, due: number, now: number): number {
  let next = stepOnce(rule, new Date(due));
  let guard = 0;
  while (next.getTime() <= now && guard++ < 5000) next = stepOnce(rule, next);
  return next.getTime();
}
