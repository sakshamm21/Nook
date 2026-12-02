import { forwardRef, useMemo, useState } from "react";
import { parseCapture } from "../lib/parser";
import { formatDue } from "../lib/dates";
import { describeRecurrence } from "../lib/recurrence";
import { useStore } from "../store";

const PRIORITY_LABEL = ["", "Low", "Medium", "High"];

export const QuickAdd = forwardRef<HTMLInputElement>(function QuickAdd(_, ref) {
  const [text, setText] = useState("");
  const addFromText = useStore((s) => s.addFromText);
  const parsed = useMemo(() => (text.trim() ? parseCapture(text) : null), [text]);

  const submit = async () => {
    if (!text.trim()) return;
    await addFromText(text);
    setText("");
  };

  return (
    <div className="quickadd">
      <input
        ref={ref}
        className="add"
        aria-label="Add a task"
        value={text}
        placeholder='Add a task…  try "gym tomorrow 6pm !high #health"'
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.nativeEvent.isComposing) void submit();
          if (e.key === "Escape" && text) {
            e.stopPropagation();
            setText("");
          }
        }}
      />
      {parsed && (parsed.dueAt !== null || parsed.priority > 0 || parsed.tags.length > 0 || parsed.list || parsed.recurrence) && (
        <div className="chips" aria-label="Parsed details">
          {parsed.dueAt !== null && <span className="chip due">{formatDue(parsed.dueAt, parsed.dueHasTime)}</span>}
          {parsed.priority > 0 && <span className={`chip p${parsed.priority}`}>{PRIORITY_LABEL[parsed.priority]}</span>}
          {parsed.recurrence && <span className="chip">↻ {describeRecurrence(parsed.recurrence)}</span>}
          {parsed.list && <span className="chip">@{parsed.list}</span>}
          {parsed.tags.map((t) => (
            <span className="chip tag" key={t}>#{t}</span>
          ))}
        </div>
      )}
    </div>
  );
});
