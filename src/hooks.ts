import { useEffect, useMemo, useState } from "react";
import { tasksForView, useStore } from "./store";
import { matchesQuery, parseQuery } from "./lib/query";
import { dayKey } from "./lib/dates";
import type { Task } from "./lib/types";

/** Re-renders on an interval; returns the current time in ms. */
export function useNow(ms = 30_000): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

export interface Visible {
  /** Tasks in display order. */
  ordered: Task[];
  /** Today view only: pinned Top 3 for the day. */
  top3: Task[];
  rest: Task[];
  searching: boolean;
}

/** The tasks shown for the current view / search, in order. */
export function useVisible(): Visible {
  const { view, tasks, lists, query } = useStore();
  const now = useNow(60_000);
  return useMemo(() => {
    const q = parseQuery(query);
    const searching = query.trim().length > 0;
    if (searching) {
      const wantsDone = q.is.includes("done");
      const found = tasks.filter((t) => (wantsDone || t.status === "todo") && matchesQuery(t, q, lists, now));
      return { ordered: found, top3: [], rest: found, searching };
    }
    const base = tasksForView(view, tasks, now);
    const sorted = view.kind === "upcoming" || view.kind === "done" ? base : [...base].sort((a, b) => a.sort - b.sort);
    if (view.kind === "today") {
      const key = dayKey(now);
      const top3 = sorted.filter((t) => t.isTop3 && t.top3Date === key);
      const rest = sorted.filter((t) => !(t.isTop3 && t.top3Date === key));
      return { ordered: [...top3, ...rest], top3, rest, searching };
    }
    return { ordered: sorted, top3: [], rest: sorted, searching };
  }, [view, tasks, lists, query, now]);
}
