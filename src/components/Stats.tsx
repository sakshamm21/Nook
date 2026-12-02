import { useMemo } from "react";
import { useStore } from "../store";
import { completionsByDay, currentStreak, focusMinutesByDay, heatmap, insight } from "../lib/stats";
import { addDays, dayKey, startOfDay } from "../lib/dates";

export function Stats() {
  const { tasks, focusSessions } = useStore();
  const now = Date.now();
  const data = useMemo(() => {
    const counts = completionsByDay(tasks);
    const focus = focusMinutesByDay(focusSessions);
    const days = Array.from({ length: 7 }, (_, i) => dayKey(addDays(startOfDay(now), -i)));
    const doneWeek = days.reduce((n, k) => n + (counts.get(k) ?? 0), 0);
    const focusWeek = days.reduce((n, k) => n + (focus.get(k) ?? 0), 0);
    const streak = currentStreak(counts, now);
    return { grid: heatmap(counts, 12, now), doneWeek, focusWeek, streak, total: [...counts.values()].reduce((a, b) => a + b, 0) };
  }, [tasks, focusSessions, now]);

  return (
    <section className="stats">
      <div className="statrow">
        <div className="stat"><b>{data.streak}</b><span>day streak</span></div>
        <div className="stat"><b>{data.doneWeek}</b><span>done · 7 days</span></div>
        <div className="stat"><b>{data.focusWeek}</b><span>focus min · 7 days</span></div>
        <div className="stat"><b>{data.total}</b><span>done · all time</span></div>
      </div>
      <p className="insight">{insight(data.streak, data.doneWeek)}</p>
      <div className="heatmap" role="img" aria-label="Completions over the last 12 weeks">
        {data.grid.map((col, ci) => (
          <div className="hcol" key={ci}>
            {col.map((c) => (
              <div key={c.key} className={`hcell l${c.level}`} title={`${c.key}: ${c.count} done`} />
            ))}
          </div>
        ))}
      </div>
      <div className="hint">Last 12 weeks · darker = more tasks completed</div>
    </section>
  );
}
