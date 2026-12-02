import * as chrono from "chrono-node";
import type { Priority } from "./types";
import { startOfDay } from "./dates";

export interface ParsedCapture {
  title: string;
  dueAt: number | null;
  dueHasTime: boolean;
  priority: Priority;
  tags: string[];
  list: string | null;
  recurrence: string | null;
}

const PRIORITY_WORDS: Record<string, Priority> = {
  high: 3, h: 3, "3": 3,
  med: 2, medium: 2, m: 2, "2": 2,
  low: 1, l: 1, "1": 1,
};

const WEEKDAYS = "monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun";

function take(text: string, re: RegExp): { text: string; match: RegExpExecArray | null } {
  const match = re.exec(text);
  if (!match) return { text, match: null };
  return { text: text.slice(0, match.index) + " " + text.slice(match.index + match[0].length), match };
}

/**
 * Parses quick-add text such as
 *   "call dentist tomorrow 5pm !high #health @personal every week"
 * into structured fields. Never throws; unknown text stays in the title.
 */
export function parseCapture(input: string, now: Date = new Date()): ParsedCapture {
  let text = input;
  let priority: Priority = 0;
  let list: string | null = null;
  let recurrence: string | null = null;
  const tags: string[] = [];

  // !priority
  {
    const r = take(text, /(^|\s)!(high|medium|med|low|h|m|l|[123])(?=\s|$)/i);
    if (r.match) {
      priority = PRIORITY_WORDS[r.match[2].toLowerCase()] ?? 0;
      text = r.text;
    }
  }
  // #tags
  for (;;) {
    const r = take(text, /(^|\s)#([\w-]+)/);
    if (!r.match) break;
    const tag = r.match[2].toLowerCase();
    if (!tags.includes(tag)) tags.push(tag);
    text = r.text;
  }
  // @list
  {
    const r = take(text, /(^|\s)@([\w-]+)/);
    if (r.match) {
      list = r.match[2];
      text = r.text;
    }
  }
  // recurrence
  {
    let r = take(text, /\bevery\s+(\d+)\s+days?\b/i);
    if (r.match) {
      recurrence = `every:${Number(r.match[1])}`;
      text = r.text;
    } else if ((r = take(text, /\bevery\s+week\s*day\b|\bweekdays\b/i)).match) {
      recurrence = "weekdays";
      text = r.text;
    } else if ((r = take(text, new RegExp(`\\bevery\\s+(${WEEKDAYS})\\b`, "i"))).match) {
      recurrence = "weekly";
      // keep the weekday so the date parser anchors the first occurrence
      text = r.text + " " + r.match![1];
    } else if ((r = take(text, /\bevery\s*day\b|\bdaily\b/i)).match) {
      recurrence = "daily";
      text = r.text;
    } else if ((r = take(text, /\bevery\s*week\b|\bweekly\b/i)).match) {
      recurrence = "weekly";
      text = r.text;
    } else if ((r = take(text, /\bevery\s*month\b|\bmonthly\b/i)).match) {
      recurrence = "monthly";
      text = r.text;
    }
  }

  // date / time
  let dueAt: number | null = null;
  let dueHasTime = false;
  const results = chrono.parse(text, now, { forwardDate: true });
  if (results.length > 0) {
    const res = results[0];
    dueHasTime = res.start.isCertain("hour");
    const date = res.start.date();
    dueAt = dueHasTime ? date.getTime() : startOfDay(date).getTime();
    text = text.slice(0, res.index) + " " + text.slice(res.index + res.text.length);
    // drop a dangling preposition left behind ("dentist at", "report by")
    text = text.replace(/\s+(at|on|by|for|due)\s*$/i, " ");
  }

  // a recurring task needs a first date; default to today
  if (recurrence && dueAt === null) {
    dueAt = startOfDay(now).getTime();
  }

  let title = text.replace(/\s+/g, " ").trim();
  if (!title) title = input.replace(/\s+/g, " ").trim();
  return { title, dueAt, dueHasTime, priority, tags, list, recurrence };
}
