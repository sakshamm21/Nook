import { useMemo, useState } from "react";
import { useStore } from "../store";
import { planCandidates, todaysTop3, wrapUp } from "../lib/planner";
import { formatDue } from "../lib/dates";
import type { Task } from "../lib/types";

function Pick({ tasks, picked, toggle, max }: { tasks: Task[]; picked: Set<number>; toggle: (id: number) => void; max?: number }) {
  return (
    <ul className="picklist">
      {tasks.map((t) => (
        <li key={t.id}>
          <label>
            <input
              type="checkbox"
              checked={picked.has(t.id)}
              disabled={max !== undefined && !picked.has(t.id) && picked.size >= max}
              onChange={() => toggle(t.id)}
            />
            <span>{t.title}</span>
            {t.dueAt !== null && <span className="chip due">{formatDue(t.dueAt, t.dueHasTime)}</span>}
          </label>
        </li>
      ))}
    </ul>
  );
}

export function Planner() {
  const { tasks, planDay, skipRitual } = useStore();
  const now = Date.now();
  const candidates = useMemo(() => planCandidates(tasks, now).slice(0, 12), [tasks, now]);
  const existing = todaysTop3(tasks, now).map((t) => t.id);
  const [picked, setPicked] = useState<Set<number>>(
    () => new Set(existing.length > 0 ? existing : candidates.slice(0, 3).map((t) => t.id)),
  );
  const toggle = (id: number) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else if (n.size < 3) n.add(id);
      return n;
    });
  const list = [...candidates, ...tasks.filter((t) => existing.includes(t.id) && !candidates.some((c) => c.id === t.id))];

  return (
    <section className="ritual">
      <h2>Good morning</h2>
      <p>Pick up to three things that would make today a good day.</p>
      {list.length === 0 ? <div className="empty">Nothing to plan yet. Add a task first.</div> : <Pick tasks={list} picked={picked} toggle={toggle} max={3} />}
      <div className="actions">
        <button className="primary" onClick={() => void planDay([...picked])}>Start my day ({picked.size}/3)</button>
        <button onClick={() => void skipRitual("planner")}>Skip</button>
      </div>
    </section>
  );
}

export function WrapUp() {
  const { tasks, rollOver, skipRitual } = useStore();
  const w = useMemo(() => wrapUp(tasks, Date.now()), [tasks]);
  const [picked, setPicked] = useState<Set<number>>(() => new Set(w.leftover.map((t) => t.id)));
  const toggle = (id: number) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <section className="ritual">
      <h2>Wrapping up</h2>
      <p>
        {w.doneToday > 0 ? `You finished ${w.doneToday} task${w.doneToday === 1 ? "" : "s"} today.` : "A quiet day, and that's fine."}
        {w.leftover.length > 0 ? " These Top 3 items are still open:" : ""}
      </p>
      {w.leftover.length > 0 && <Pick tasks={w.leftover} picked={picked} toggle={toggle} />}
      <div className="actions">
        {w.leftover.length > 0 ? (
          <button className="primary" onClick={() => void rollOver([...picked])}>Roll over to tomorrow</button>
        ) : null}
        <button onClick={() => void skipRitual("wrapup")}>{w.leftover.length > 0 ? "Leave as is" : "Done"}</button>
      </div>
    </section>
  );
}
