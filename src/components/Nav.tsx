import { useState } from "react";
import { useStore, tasksForView } from "../store";
import type { View } from "../store";
import { useNow } from "../hooks";

const COLORS = ["#4f6bed", "#16a34a", "#e11d48", "#d97706", "#0891b2", "#9333ea"];

export function Nav() {
  const { view, setView, lists, tasks, addList } = useStore();
  const now = useNow(60_000);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");

  const count = (v: View) => (v.kind === "done" ? 0 : tasksForView(v, tasks, now).length);
  const items: { v: View; label: string }[] = [
    { v: { kind: "today" }, label: "Today" },
    { v: { kind: "inbox" }, label: "Inbox" },
    { v: { kind: "upcoming" }, label: "Upcoming" },
    { v: { kind: "done" }, label: "Done" },
  ];
  const active = (v: View) => view.kind === v.kind && (v.kind !== "list" || (view.kind === "list" && view.listId === v.listId));

  const create = async () => {
    const n = name.trim();
    setAdding(false);
    setName("");
    if (!n) return;
    const id = await addList(n, COLORS[lists.length % COLORS.length]);
    setView({ kind: "list", listId: id });
  };

  return (
    <nav className="nav" aria-label="Views">
      {items.map(({ v, label }) => (
        <button key={label} className={`tab ${active(v) ? "active" : ""}`} aria-current={active(v) ? "page" : undefined} onClick={() => setView(v)}>
          {label}
          {count(v) > 0 && <span className="count">{count(v)}</span>}
        </button>
      ))}
      {lists.map((l) => {
        const v: View = { kind: "list", listId: l.id };
        return (
          <button key={l.id} className={`tab ${active(v) ? "active" : ""}`} aria-current={active(v) ? "page" : undefined} onClick={() => setView(v)}>
            <span className="dot" style={{ background: l.color }} />
            {l.name}
            {count(v) > 0 && <span className="count">{count(v)}</span>}
          </button>
        );
      })}
      {adding ? (
        <input
          className="newlist"
          aria-label="New list name"
          autoFocus
          value={name}
          placeholder="List name"
          onChange={(e) => setName(e.target.value)}
          onBlur={() => void create()}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Enter") void create();
            if (e.key === "Escape") {
              setName("");
              setAdding(false);
            }
          }}
        />
      ) : (
        <button className="tab plus" title="New list" aria-label="New list" onClick={() => setAdding(true)}>+</button>
      )}
    </nav>
  );
}
