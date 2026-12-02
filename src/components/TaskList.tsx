import { useRef } from "react";
import { useStore } from "../store";
import { useNow, useVisible } from "../hooks";
import { TaskItem } from "./TaskItem";
import { pickNow } from "../lib/planner";
import type { Task } from "../lib/types";

const EMPTY: Record<string, string> = {
  today: "Nothing due today. Enjoy the calm, or add a task above.",
  upcoming: "Nothing scheduled ahead.",
  inbox: "Your inbox is empty.",
  done: "Completed tasks will show up here.",
  list: "This list is empty.",
};

export function TaskList() {
  const { view, tasks, selected, reorder, bulk, clearSelection, lists, setView } = useStore();
  const visible = useVisible();
  const now = useNow(60_000);
  const dragId = useRef<number | null>(null);
  const sortable = !visible.searching && view.kind !== "upcoming" && view.kind !== "done";
  const suggestion = view.kind === "today" && !visible.searching ? pickNow(tasks, now) : null;

  const dropOn = (target: Task, before: boolean) => {
    const id = dragId.current;
    dragId.current = null;
    if (id === null || id === target.id) return;
    const arr = visible.ordered.filter((t) => t.id !== id);
    const i = arr.findIndex((t) => t.id === target.id);
    const at = before ? i : i + 1;
    const prev = arr[at - 1]?.sort;
    const next = arr[at]?.sort;
    const sort = prev === undefined ? (next ?? 0) - 1 : next === undefined ? prev + 1 : (prev + next) / 2;
    void reorder(id, sort);
  };

  const render = (t: Task) => (
    <TaskItem
      key={t.id}
      task={t}
      now={now}
      dragProps={
        sortable
          ? {
              draggable: true,
              onDragStart: (e) => {
                dragId.current = t.id;
                e.dataTransfer.effectAllowed = "move";
              },
              onDragOver: (e) => {
                if (dragId.current !== null) e.preventDefault();
              },
              onDrop: (e) => {
                e.preventDefault();
                const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                dropOn(t, e.clientY < r.top + r.height / 2);
              },
            }
          : {}
      }
    />
  );

  return (
    <div className="listwrap">
      {selected.size > 0 && (
        <div className="bulkbar">
          <span>{selected.size} selected</span>
          <button onClick={() => void bulk("done")}>Complete</button>
          <select defaultValue="" onChange={(e) => e.target.value && void bulk({ priority: Number(e.target.value) as 0 | 1 | 2 | 3 })}>
            <option value="" disabled>Priority…</option>
            <option value="0">None</option><option value="1">Low</option><option value="2">Medium</option><option value="3">High</option>
          </select>
          <select defaultValue="" onChange={(e) => e.target.value !== "" && void bulk({ list: e.target.value === "inbox" ? null : Number(e.target.value) })}>
            <option value="" disabled>Move to…</option>
            <option value="inbox">Inbox</option>
            {lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
          <button className="danger" onClick={() => void bulk("delete")}>Delete</button>
          <button onClick={clearSelection}>✕</button>
        </div>
      )}

      {suggestion && (
        <div className="now">
          <span className="label">Now</span>
          <span className="nowtitle">{suggestion.title}</span>
          <button onClick={() => useStore.getState().startFocus(suggestion.id)}>⏱ Focus</button>
        </div>
      )}

      {visible.searching && <div className="sectionhead">{visible.ordered.length} result{visible.ordered.length === 1 ? "" : "s"}</div>}

      {visible.ordered.length === 0 ? (
        <div className="empty">
          {visible.searching ? "No tasks match." : EMPTY[view.kind] ?? ""}
          {!visible.searching && view.kind === "today" && (
            <button className="link" onClick={() => setView({ kind: "inbox" })}>Open inbox</button>
          )}
        </div>
      ) : (
        <>
          {visible.top3.length > 0 && (
            <>
              <div className="sectionhead">★ Top 3</div>
              <ul className="tasks">{visible.top3.map(render)}</ul>
              {visible.rest.length > 0 && <div className="sectionhead">Everything else</div>}
            </>
          )}
          <ul className="tasks">{(visible.top3.length > 0 ? visible.rest : visible.ordered).map(render)}</ul>
        </>
      )}
    </div>
  );
}
