import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "../src/lib/db";
import * as repo from "../src/lib/repo";

const T0 = new Date(2026, 11, 2, 10, 0).getTime();
let db: Db;
beforeEach(() => {
  db = memDbFactory();
});
import { memDb as memDbFactory } from "./helpers";

async function one(id: number) {
  const snap = await repo.loadSnapshot(db);
  return snap.tasks.find((t) => t.id === id)!;
}

describe("tasks", () => {
  it("adds, loads and edits a task with tags", async () => {
    const id = await repo.addTask(db, { title: "Write plan", priority: 2, tags: ["Work", "work", "deep"] }, T0);
    let t = await one(id);
    expect(t).toMatchObject({ title: "Write plan", priority: 2, status: "todo", listId: null });
    expect(t.tags.sort()).toEqual(["deep", "work"]);

    await repo.updateTask(db, id, { title: "Write the plan", priority: 3 }, T0 + 1);
    await repo.setTaskTags(db, id, ["home"]);
    t = await one(id);
    expect(t).toMatchObject({ title: "Write the plan", priority: 3, updatedAt: T0 + 1 });
    expect(t.tags).toEqual(["home"]);
    const tags = await db.select("SELECT * FROM tags");
    expect(tags).toHaveLength(1); // unused tags are cleaned up
  });

  it("defaults the reminder to the due time when a time is set", async () => {
    const id = await repo.addTask(db, { title: "x", dueAt: T0 + 3600_000, dueHasTime: true }, T0);
    expect((await one(id)).remindAt).toBe(T0 + 3600_000);
    const id2 = await repo.addTask(db, { title: "all-day", dueAt: T0, dueHasTime: false }, T0);
    expect((await one(id2)).remindAt).toBeNull();
  });

  it("completes and un-completes", async () => {
    const id = await repo.addTask(db, { title: "x" }, T0);
    await repo.setDone(db, await one(id), true, T0 + 5);
    expect(await one(id)).toMatchObject({ status: "done", completedAt: T0 + 5 });
    await repo.setDone(db, await one(id), false, T0 + 6);
    expect(await one(id)).toMatchObject({ status: "todo", completedAt: null });
  });

  it("spawns the next occurrence when a recurring task is completed", async () => {
    const due = new Date(2026, 11, 2, 9, 0).getTime();
    const id = await repo.addTask(db, { title: "Standup", dueAt: due, dueHasTime: true, recurrence: "daily", tags: ["work"] }, T0);
    await repo.addSubtask(db, id, "prep notes");
    const spawned = await repo.setDone(db, await one(id), true, T0);
    expect(spawned).not.toBeNull();
    const next = await one(spawned!);
    expect(next.dueAt).toBe(new Date(2026, 11, 3, 9, 0).getTime());
    expect(next.remindAt).toBe(next.dueAt);
    expect(next.tags).toEqual(["work"]);
    expect(next.subtasks.map((s) => [s.title, s.done])).toEqual([["prep notes", false]]);
    expect((await one(id)).status).toBe("done");
  });

  it("deletes a task and restores it (undo) with tags and subtasks", async () => {
    const id = await repo.addTask(db, { title: "Oops", tags: ["a"] }, T0);
    await repo.addSubtask(db, id, "s1");
    const before = await one(id);
    await repo.deleteTask(db, id);
    expect((await repo.loadSnapshot(db)).tasks).toHaveLength(0);
    await repo.restoreTask(db, before);
    const after = await one(id);
    expect(after.title).toBe("Oops");
    expect(after.tags).toEqual(["a"]);
    expect(after.subtasks).toHaveLength(1);
  });

  it("marks Top 3 for a day", async () => {
    const id = await repo.addTask(db, { title: "x" }, T0);
    await repo.setTop3(db, id, true, "2026-12-02");
    expect(await one(id)).toMatchObject({ isTop3: true, top3Date: "2026-12-02" });
    await repo.setTop3(db, id, false, "2026-12-02");
    expect(await one(id)).toMatchObject({ isTop3: false, top3Date: null });
  });
});

describe("subtasks and lists", () => {
  it("toggles and deletes subtasks, cascades on task delete", async () => {
    const id = await repo.addTask(db, { title: "x" }, T0);
    const s = await repo.addSubtask(db, id, "one");
    await repo.addSubtask(db, id, "two");
    await repo.setSubtaskDone(db, s, true);
    expect((await one(id)).subtasks.map((x) => x.done)).toEqual([true, false]);
    await repo.deleteSubtask(db, s);
    expect((await one(id)).subtasks).toHaveLength(1);
    await repo.deleteTask(db, id);
    expect(await db.select("SELECT * FROM subtasks")).toHaveLength(0);
  });

  it("moves tasks back to the Inbox when their list is deleted", async () => {
    const list = await repo.addList(db, "Work", "#123456");
    const id = await repo.addTask(db, { title: "x", listId: list }, T0);
    expect((await one(id)).listId).toBe(list);
    await repo.updateList(db, list, { name: "Job" });
    expect((await repo.loadSnapshot(db)).lists[0].name).toBe("Job");
    await repo.deleteList(db, list);
    expect((await one(id)).listId).toBeNull();
  });
});

describe("reminders", () => {
  it("finds due reminders, marks them, snoozes them, and re-arms on date change", async () => {
    const id = await repo.addTask(db, { title: "x", dueAt: T0 + 1000, dueHasTime: true }, T0);
    expect(await repo.dueReminders(db, T0)).toHaveLength(0);
    expect(await repo.nextReminderAt(db)).toBe(T0 + 1000);
    expect((await repo.dueReminders(db, T0 + 1000)).map((t) => t.id)).toEqual([id]);

    await repo.markReminded(db, id);
    expect(await repo.dueReminders(db, T0 + 5000)).toHaveLength(0);
    expect(await repo.nextReminderAt(db)).toBeNull();

    await repo.snoozeTask(db, id, T0 + 600_000);
    expect(await repo.dueReminders(db, T0 + 599_999)).toHaveLength(0);
    expect(await repo.dueReminders(db, T0 + 600_000)).toHaveLength(1);

    await repo.markReminded(db, id);
    await repo.updateTask(db, id, { dueAt: T0 + 9000, remindAt: T0 + 9000 });
    expect(await repo.dueReminders(db, T0 + 9000)).toHaveLength(1);
  });

  it("does not remind about completed tasks", async () => {
    const id = await repo.addTask(db, { title: "x", dueAt: T0, dueHasTime: true }, T0);
    await repo.setDone(db, await one(id), true, T0);
    expect(await repo.dueReminders(db, T0 + 1)).toHaveLength(0);
  });
});

describe("settings, focus and export", () => {
  it("upserts settings", async () => {
    await repo.setSetting(db, "theme", "dark");
    await repo.setSetting(db, "theme", "light");
    expect(await repo.getSettings(db)).toEqual({ theme: "light" });
  });

  it("logs focus sessions and totals them per task", async () => {
    const id = await repo.addTask(db, { title: "x" }, T0);
    await repo.logFocus(db, { taskId: id, startedAt: T0, durationSec: 1500, completed: true });
    await repo.logFocus(db, { taskId: id, startedAt: T0 + 1, durationSec: 300, completed: false });
    expect((await repo.listFocus(db))).toHaveLength(2);
    expect((await repo.focusSecondsByTask(db)).get(id)).toBe(1800);
  });

  it("exports JSON and Markdown", async () => {
    const list = await repo.addList(db, "Work", "#111111");
    const a = await repo.addTask(db, { title: "Inbox thing" }, T0);
    const b = await repo.addTask(db, { title: "Work thing", listId: list, tags: ["x"] }, T0);
    await repo.addSubtask(db, b, "sub");
    await repo.setDone(db, await one(a), true, T0);
    const data = await repo.exportAll(db, T0);
    expect(data.version).toBe(1);
    expect(data.tasks).toHaveLength(2);
    const md = repo.exportMarkdown(data);
    expect(md).toContain("## Inbox");
    expect(md).toContain("- [x] Inbox thing");
    expect(md).toContain("## Work");
    expect(md).toContain("- [ ] Work thing #x");
    expect(md).toContain("  - [ ] sub");
  });
});
