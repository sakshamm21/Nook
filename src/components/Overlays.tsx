import { useStore } from "../store";
import { useNow } from "../hooks";

export function fmtClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

export function Reminders() {
  const { reminders, snooze, dismissReminder, toggleDone } = useStore();
  if (reminders.length === 0) return null;
  return (
    <div className="reminders" role="alert">
      {reminders.map((t) => (
        <div className="reminder" key={t.id}>
          <div className="rtitle">⏰ {t.title}</div>
          <div className="ractions">
            <button onClick={() => void snooze(t.id, 10)}>10 min</button>
            <button onClick={() => void snooze(t.id, 60)}>1 hr</button>
            <button onClick={() => void snooze(t.id, "tomorrow")}>Tomorrow</button>
            <button className="primary" onClick={() => { void toggleDone(t.id); dismissReminder(t.id); }}>Done</button>
            <button onClick={() => dismissReminder(t.id)} aria-label="Dismiss">✕</button>
          </div>
        </div>
      ))}
    </div>
  );
}

export function Toast() {
  const msg = useStore((s) => s.toastMsg);
  return msg ? <div className="toast" role="status">{msg}</div> : null;
}

export function FocusBar() {
  const { focus, tasks, stopFocus, startFocus } = useStore();
  const now = useNow(1000);
  if (!focus) return null;
  const task = tasks.find((t) => t.id === focus.taskId);
  return (
    <div className={`focusbar ${focus.kind}`}>
      <span className="clock">{fmtClock(focus.endsAt - now)}</span>
      <span className="ftitle">{focus.kind === "break" ? "Break" : task?.title ?? "Focus"}</span>
      {focus.kind === "focus" && <button onClick={() => { void stopFocus(true).then(() => startFocus(null, "break")); }}>Finish</button>}
      <button onClick={() => void stopFocus(false)}>Stop</button>
    </div>
  );
}
