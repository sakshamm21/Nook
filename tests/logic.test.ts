import { describe, expect, it } from "vitest";
import type { FocusSession, Task, TaskList } from "../src/lib/types";
import { hasFilters, matchesQuery, parseQuery } from "../src/lib/query";
import { pickNow, planCandidates, urgencyScore, wrapUp } from "../src/lib/planner";
import { completionsByDay, currentStreak, focusMinutesByDay, heatmap } from "../src/lib/stats";
import { renderMarkdown } from "../src/lib/markdown";
import { dayKey, formatDue, isOverdue } from "../src/lib/dates";

const now = new Date(2026, 11, 2, 10, 0).getTime();

let nextId = 1;
function task(p: Partial<Task> = {}): Task {
  return {
    id: nextId++, title: "t", notes: "", listId: null, status: "todo", priority: 0, dueAt: null,
    dueHasTime: false, remindAt: null, reminded: false, recurrence: null, isTop3: false, top3Date: null,
    sort: 0, createdAt: now, completedAt: null, updatedAt: now, tags: [], subtasks: [], ...p,
  };
}
const lists: TaskList[] = [{ id: 1, name: "Work", color: "#fff", icon: "", sort: 0 }];

describe("query", () => {
  it("parses filters and free text", () => {
    const q = parseQuery("tag:work due:today p:high fix bug");
    expect(q).toMatchObject({ tag: ["work"], due: ["today"], priority: ["high"], text: ["fix", "bug"] });
    expect(hasFilters(q)).toBe(true);
    expect(hasFilters(parseQuery("just words"))).toBe(false);
  });

  it("filters tasks", () => {
    const a = task({ title: "Fix login bug", tags: ["work"], priority: 3, dueAt: new Date(2026, 11, 2).getTime(), listId: 1 });
    const b = task({ title: "Buy milk", tags: ["home"] });
    const m = (s: string, t: Task) => matchesQuery(t, parseQuery(s), lists, now);
    expect(m("tag:work", a)).toBe(true);
    expect(m("tag:work", b)).toBe(false);
    expect(m("due:today", a)).toBe(true);
    expect(m("due:none", b)).toBe(true);
    expect(m("priority:high", a)).toBe(true);
    expect(m("list:work", a)).toBe(true);
    expect(m("list:inbox", b)).toBe(true);
    expect(m("login bug", a)).toBe(true);
    expect(m("is:done", a)).toBe(false);
    expect(m("due:overdue", a)).toBe(false);
    expect(m("bogus:thing", a)).toBe(false); // unknown keys are plain text, not found in the task
  });
});

describe("planner", () => {
  it("ranks overdue and high priority first", () => {
    const overdue = task({ title: "overdue", dueAt: new Date(2026, 11, 1).getTime() });
    const high = task({ title: "high", priority: 3 });
    const later = task({ title: "later", dueAt: new Date(2026, 11, 20).getTime() });
    expect(pickNow([later, high, overdue], now)?.title).toBe("overdue");
    expect(urgencyScore(high, now)).toBeGreaterThan(urgencyScore(later, now));
  });

  it("returns null when nothing is open", () => {
    expect(pickNow([task({ status: "done" })], now)).toBeNull();
  });

  it("suggests today's and important tasks as Top 3 candidates", () => {
    const today = task({ dueAt: new Date(2026, 11, 2).getTime() });
    const important = task({ priority: 2 });
    const noise = task({});
    expect(planCandidates([noise, important, today], now).map((t) => t.id)).toEqual(
      expect.arrayContaining([today.id, important.id]),
    );
    expect(planCandidates([noise], now)).toHaveLength(0);
  });

  it("summarises the day", () => {
    const key = dayKey(now);
    const w = wrapUp(
      [
        task({ status: "done", completedAt: now }),
        task({ isTop3: true, top3Date: key }),
        task({ isTop3: true, top3Date: "2020-01-01" }),
      ],
      now,
    );
    expect(w.doneToday).toBe(1);
    expect(w.leftover).toHaveLength(1);
  });
});

describe("stats", () => {
  const day = (n: number) => new Date(2026, 11, 2 - n, 12).getTime();
  const done = (n: number) => task({ status: "done", completedAt: day(n) });

  it("counts a streak ending today or yesterday", () => {
    const c = completionsByDay([done(0), done(1), done(2), done(4)]);
    expect(currentStreak(c, now)).toBe(3);
    expect(currentStreak(completionsByDay([done(1), done(2)]), now)).toBe(2);
    expect(currentStreak(completionsByDay([done(3)]), now)).toBe(0);
  });

  it("builds a week-aligned heatmap with no future days counted", () => {
    const grid = heatmap(completionsByDay([done(0), done(0), done(1)]), 4, now);
    expect(grid).toHaveLength(4);
    expect(grid.every((c) => c.length === 7)).toBe(true);
    const flat = grid.flat();
    expect(flat.find((c) => c.key === dayKey(now))?.count).toBe(2);
    expect(flat.filter((c) => c.count > 0)).toHaveLength(2);
  });

  it("sums completed focus minutes per day", () => {
    const s: FocusSession[] = [
      { id: 1, taskId: null, startedAt: now, durationSec: 1500, completed: true },
      { id: 2, taskId: null, startedAt: now, durationSec: 600, completed: false },
    ];
    expect(focusMinutesByDay(s).get(dayKey(now))).toBe(25);
  });
});

describe("markdown", () => {
  it("renders the supported subset", () => {
    const html = renderMarkdown("# Hi\n- **a**\n- `b`\n\n*em* [x](https://e.com)");
    expect(html).toContain("<h3>Hi</h3>");
    expect(html).toContain("<li><strong>a</strong></li>");
    expect(html).toContain("<code>b</code>");
    expect(html).toContain('<a href="https://e.com"');
  });

  it("escapes HTML and refuses non-http links", () => {
    const html = renderMarkdown('<script>alert(1)</script> [x](javascript:alert(1))');
    expect(html).not.toContain("<script>");
    expect(html).not.toContain('href="javascript');
  });
});

describe("dates", () => {
  it("formats relative due labels and overdue state", () => {
    expect(formatDue(new Date(2026, 11, 2).getTime(), false, now)).toBe("Today");
    expect(formatDue(new Date(2026, 11, 3).getTime(), false, now)).toBe("Tomorrow");
    expect(isOverdue(new Date(2026, 11, 1).getTime(), false, now)).toBe(true);
    expect(isOverdue(new Date(2026, 11, 2).getTime(), false, now)).toBe(false);
    expect(isOverdue(now - 1000, true, now)).toBe(true);
    expect(isOverdue(null, false, now)).toBe(false);
  });
});
