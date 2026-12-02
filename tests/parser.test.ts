import { describe, expect, it } from "vitest";
import { parseCapture } from "../src/lib/parser";

// Wednesday 2 Dec 2026, 10:00 local
const now = new Date(2026, 11, 2, 10, 0, 0);

describe("parseCapture", () => {
  it("keeps plain text as the title", () => {
    const r = parseCapture("buy milk", now);
    expect(r).toMatchObject({ title: "buy milk", dueAt: null, priority: 0, tags: [], list: null, recurrence: null });
  });

  it("parses date, time, priority and tag", () => {
    const r = parseCapture("call dentist tomorrow 5pm !high #health", now);
    expect(r.title).toBe("call dentist");
    expect(r.priority).toBe(3);
    expect(r.tags).toEqual(["health"]);
    expect(r.dueHasTime).toBe(true);
    expect(new Date(r.dueAt!)).toEqual(new Date(2026, 11, 3, 17, 0));
  });

  it("treats a date without a time as all-day (midnight)", () => {
    const r = parseCapture("pay rent tomorrow", now);
    expect(r.dueHasTime).toBe(false);
    expect(new Date(r.dueAt!)).toEqual(new Date(2026, 11, 3, 0, 0));
    expect(r.title).toBe("pay rent");
  });

  it("parses priority words and numbers", () => {
    expect(parseCapture("a !low", now).priority).toBe(1);
    expect(parseCapture("a !med", now).priority).toBe(2);
    expect(parseCapture("a !3", now).priority).toBe(3);
    expect(parseCapture("wow!high is not a token", now).priority).toBe(0);
  });

  it("collects multiple tags, de-duplicated and lower-cased", () => {
    expect(parseCapture("x #Work #home #work", now).tags).toEqual(["work", "home"]);
  });

  it("parses @list", () => {
    const r = parseCapture("finish essay @study friday", now);
    expect(r.list).toBe("study");
    expect(r.title).toBe("finish essay");
  });

  it("parses recurrence rules", () => {
    expect(parseCapture("water plants every day", now).recurrence).toBe("daily");
    expect(parseCapture("standup weekdays 9am", now).recurrence).toBe("weekdays");
    expect(parseCapture("review weekly", now).recurrence).toBe("weekly");
    expect(parseCapture("rent monthly", now).recurrence).toBe("monthly");
    expect(parseCapture("stretch every 3 days", now).recurrence).toBe("every:3");
  });

  it("anchors 'every monday' to the next Monday", () => {
    const r = parseCapture("gym every monday", now);
    expect(r.recurrence).toBe("weekly");
    expect(new Date(r.dueAt!).getDay()).toBe(1);
    expect(r.title).toBe("gym");
  });

  it("gives a recurring task without a date a start of today", () => {
    const r = parseCapture("meditate daily", now);
    expect(new Date(r.dueAt!)).toEqual(new Date(2026, 11, 2, 0, 0));
  });

  it("falls back to the raw text if everything is consumed", () => {
    expect(parseCapture("tomorrow", now).title).toBe("tomorrow");
  });

  it("removes a dangling 'at'", () => {
    expect(parseCapture("lunch with Sam at 1pm", now).title).toBe("lunch with Sam");
  });
});
