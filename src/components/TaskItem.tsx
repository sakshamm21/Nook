import { useEffect, useRef, useState } from "react";
import type { Task } from "../lib/types";
import { useStore } from "../store";
import { dayKey, formatDue, isOverdue } from "../lib/dates";
import { describeRecurrence } from "../lib/recurrence";
import { renderMarkdown } from "../lib/markdown";

export const PRIORITY_NAMES = ["None", "Low", "Medium", "High"];

interface Props {
  task: Task;
  now: number;
  dragProps: React.HTMLAttributes<HTMLLIElement>;
}

export function TaskItem({ task, now, dragProps }: Props) {
  const s = useStore();
  const expanded = s.expandedId === task.id;
  const editing = s.editingId === task.id;
  const selected = s.selected.has(task.id);
  const cursor = s.cursorId === task.id;
  const list = s.lists.find((l) => l.id === task.listId);
  const done = task.status === "done";
  const top3Today = task.isTop3 && task.top3Date === dayKey(now);
  const doneSubs = task.subtasks.filter((x) => x.done).length;
  const ref = useRef<HTMLLIElement>(null);

  useEffect(() => {
    if (cursor) ref.current?.scrollIntoView({ block: "nearest" });
  }, [cursor]);

  const onRowClick = (e: React.MouseEvent) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey) {
      s.select(task.id, true);
      return;
    }
    s.setCursor(task.id);
  };

  return (
    <li
      ref={ref}
      {...dragProps}
      className={`task p${task.priority} ${done ? "done" : ""} ${selected ? "selected" : ""} ${cursor ? "cursor" : ""}`}
      onClick={onRowClick}
      aria-current={cursor ? "true" : undefined}
    >
      <div className="row">
        <button
          className={`check ${done ? "on" : ""}`}
          aria-label={done ? "Mark as not done" : "Mark as done"}
          onClick={(e) => {
            e.stopPropagation();
            void s.toggleDone(task.id);
          }}
        >
          {done ? "✓" : ""}
        </button>
        <div className="body" onDoubleClick={() => s.setEditing(task.id)}>
          {editing ? (
            <TitleEditor task={task} />
          ) : (
            <span className="title">{task.title}</span>
          )}
          <div className="meta">
            {list && <span className="chip" style={{ borderColor: list.color, color: list.color }}>{list.name}</span>}
            {task.dueAt !== null && (
              <span className={`chip due ${isOverdue(task.dueAt, task.dueHasTime, now) && !done ? "overdue" : ""}`}>
                {formatDue(task.dueAt, task.dueHasTime, now)}
              </span>
            )}
            {task.recurrence && <span className="chip" title={describeRecurrence(task.recurrence)}>↻</span>}
            {task.tags.map((t) => (
              <span className="chip tag" key={t}>#{t}</span>
            ))}
            {task.subtasks.length > 0 && <span className="chip">{doneSubs}/{task.subtasks.length}</span>}
            {s.focusSeconds.get(task.id) ? <span className="chip">⏱ {Math.round((s.focusSeconds.get(task.id) ?? 0) / 60)}m</span> : null}
          </div>
        </div>
        <button
          className={`icon star ${top3Today ? "on" : ""}`}
          title={top3Today ? "Remove from Top 3" : "Add to today's Top 3"}
          aria-label="Toggle Top 3"
          onClick={(e) => {
            e.stopPropagation();
            void s.setTop3(task.id, !top3Today);
          }}
        >
          {top3Today ? "★" : "☆"}
        </button>
        <button
          className="icon"
          title="Details"
          aria-label="Toggle details"
          aria-expanded={expanded}
          onClick={(e) => {
            e.stopPropagation();
            s.setExpanded(expanded ? null : task.id);
          }}
        >
          {expanded ? "▾" : "▸"}
        </button>
      </div>
      {expanded && <Detail task={task} />}
    </li>
  );
}

function TitleEditor({ task }: { task: Task }) {
  const { patch, setEditing } = useStore();
  const [v, setV] = useState(task.title);
  const commit = () => {
    const t = v.trim();
    if (t && t !== task.title) void patch(task.id, { title: t }, "rename");
    setEditing(null);
  };
  return (
    <input
      className="inline-edit"
      autoFocus
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") commit();
        if (e.key === "Escape") setEditing(null);
      }}
    />
  );
}

const pad = (n: number) => String(n).padStart(2, "0");

function Detail({ task }: { task: Task }) {
  const s = useStore();
  const [preview, setPreview] = useState(false);
  const [notes, setNotes] = useState(task.notes);
  const [sub, setSub] = useState("");
  const [tags, setTags] = useState(task.tags.join(", "));
  const dateVal = task.dueAt !== null ? dayKey(task.dueAt) : "";
  const timeVal = task.dueAt !== null && task.dueHasTime ? `${pad(new Date(task.dueAt).getHours())}:${pad(new Date(task.dueAt).getMinutes())}` : "";

  const setDue = (date: string, time: string) => {
    if (!date) {
      void s.patch(task.id, { dueAt: null, dueHasTime: false, remindAt: null }, "due date");
      return;
    }
    const [y, m, d] = date.split("-").map(Number);
    const [hh, mm] = time ? time.split(":").map(Number) : [0, 0];
    const at = new Date(y, m - 1, d, hh, mm).getTime();
    void s.patch(task.id, { dueAt: at, dueHasTime: !!time, remindAt: time ? at : null }, "due date");
  };

  const recurrenceOptions = ["", "daily", "weekdays", "weekly", "monthly"];
  const recVal = task.recurrence ?? "";
  const custom = recVal.startsWith("every:") ? recVal : "";

  return (
    <div className="detail" onClick={(e) => e.stopPropagation()}>
      <div className="grid">
        <label>Date
          <input type="date" value={dateVal} onChange={(e) => setDue(e.target.value, timeVal)} />
        </label>
        <label>Time
          <input type="time" value={timeVal} disabled={!dateVal} onChange={(e) => setDue(dateVal, e.target.value)} />
        </label>
        <label>Priority
          <select value={task.priority} onChange={(e) => void s.patch(task.id, { priority: Number(e.target.value) as Task["priority"] }, "priority")}>
            {PRIORITY_NAMES.map((n, i) => <option key={n} value={i}>{n}</option>)}
          </select>
        </label>
        <label>List
          <select value={task.listId ?? ""} onChange={(e) => void s.patch(task.id, { listId: e.target.value ? Number(e.target.value) : null }, "list")}>
            <option value="">Inbox</option>
            {s.lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        </label>
        <label>Repeat
          <select
            value={custom ? "custom" : recVal}
            onChange={(e) => {
              const v = e.target.value;
              if (v === "custom") {
                const n = Number(window.prompt("Repeat every how many days?", "3"));
                if (Number.isInteger(n) && n > 0) void s.patch(task.id, { recurrence: `every:${n}` }, "repeat");
              } else void s.patch(task.id, { recurrence: v || null }, "repeat");
            }}
          >
            {recurrenceOptions.map((r) => <option key={r} value={r}>{r ? describeRecurrence(r) : "Never"}</option>)}
            <option value="custom">{custom ? describeRecurrence(custom) : "Every N days…"}</option>
          </select>
        </label>
        <label>Tags
          <input
            value={tags}
            placeholder="work, home"
            onChange={(e) => setTags(e.target.value)}
            onBlur={() => void s.setTags(task.id, tags.split(",").map((t) => t.replace(/^#/, "").trim()).filter(Boolean))}
            onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
          />
        </label>
      </div>

      <div className="subtasks">
        {task.subtasks.map((st) => (
          <div className="sub" key={st.id}>
            <input type="checkbox" checked={st.done} onChange={(e) => void s.toggleSub(st.id, e.target.checked)} />
            <span className={st.done ? "struck" : ""}>{st.title}</span>
            <button className="icon" aria-label="Delete subtask" onClick={() => void s.removeSub(st.id)}>×</button>
          </div>
        ))}
        <input
          className="subadd"
          value={sub}
          placeholder="Add a subtask…"
          onChange={(e) => setSub(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Enter") {
              void s.addSub(task.id, sub);
              setSub("");
            }
          }}
        />
      </div>

      <div className="notes">
        <div className="notes-head">
          <span>Notes (markdown)</span>
          <button className="link" onClick={() => setPreview(!preview)}>{preview ? "Edit" : "Preview"}</button>
        </div>
        {preview ? (
          <div className="md" dangerouslySetInnerHTML={{ __html: renderMarkdown(notes) }} />
        ) : (
          <textarea
            value={notes}
            rows={4}
            placeholder="Details, links, checklists…"
            onChange={(e) => setNotes(e.target.value)}
            onBlur={() => notes !== task.notes && void s.patch(task.id, { notes }, "notes")}
            onKeyDown={(e) => e.stopPropagation()}
          />
        )}
      </div>

      <div className="actions">
        <button onClick={() => s.startFocus(task.id)}>⏱ Focus</button>
        <button className="danger" onClick={() => void s.remove(task.id)}>Delete</button>
      </div>
    </div>
  );
}
