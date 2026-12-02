import { useStore } from "../store";
import { useNow } from "../hooks";
import { pickNow } from "../lib/planner";
import { fmtClock } from "./Overlays";

export function MiniBar() {
  const { tasks, focus, setMode, toggleDone, stopFocus } = useStore();
  const now = useNow(focus ? 1000 : 30_000);
  const focusTask = focus ? tasks.find((t) => t.id === focus.taskId) : undefined;
  const task = focusTask ?? pickNow(tasks, now);
  return (
    <div className={`minibar ${focus ? focus.kind : ""}`} data-tauri-drag-region>
      {task && !focus?.kind.startsWith("break") && (
        <button className="check" aria-label="Mark as done" onClick={() => void toggleDone(task.id)} />
      )}
      <span className="mtitle" data-tauri-drag-region>
        {focus?.kind === "break" ? "Break" : task ? task.title : "All clear"}
      </span>
      {focus && <span className="clock">{fmtClock(focus.endsAt - now)}</span>}
      {focus && <button className="icon" title="Stop timer" aria-label="Stop timer" onClick={() => void stopFocus(false)}>■</button>}
      <button className="icon" title="Expand" aria-label="Expand" onClick={() => void setMode("pinned")}>⤢</button>
    </div>
  );
}
