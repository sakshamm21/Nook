import { useEffect, useMemo, useRef, useState } from "react";
import { useStore } from "../store";
import { THEMES } from "../lib/themes";
import { hasFilters, matchesQuery, parseQuery } from "../lib/query";
import { pickNow } from "../lib/planner";

interface Item {
  id: string;
  label: string;
  hint?: string;
  run: () => void;
}

export function Palette() {
  const s = useStore();
  const [q, setQ] = useState("");
  const [i, setI] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);

  const items = useMemo<Item[]>(() => {
    const go = (kind: "today" | "inbox" | "upcoming" | "done" | "stats" | "settings") => () => s.setView({ kind });
    const base: Item[] = [
      { id: "v-today", label: "Go to Today", run: go("today") },
      { id: "v-inbox", label: "Go to Inbox", run: go("inbox") },
      { id: "v-upcoming", label: "Go to Upcoming", run: go("upcoming") },
      { id: "v-done", label: "Go to Done", run: go("done") },
      ...s.lists.map((l): Item => ({ id: `l-${l.id}`, label: `Go to list: ${l.name}`, run: () => s.setView({ kind: "list", listId: l.id }) })),
      { id: "a-stats", label: "Show stats", run: go("stats") },
      { id: "a-settings", label: "Open settings", run: go("settings") },
      { id: "a-plan", label: "Plan my day (Top 3)", run: () => s.setView({ kind: "planner" }) },
      { id: "a-wrap", label: "Evening wrap-up", run: () => s.setView({ kind: "wrapup" }) },
      { id: "a-focus", label: "Start focus on the best next task", hint: "Ctrl+Shift+F", run: () => { const t = pickNow(s.tasks, Date.now()); s.startFocus(t?.id ?? null); } },
      { id: "a-break", label: "Start a break", run: () => s.startFocus(null, "break") },
      { id: "a-pin", label: s.mode === "pinned" ? "Unpin window (pop-up mode)" : "Pin window on top", run: () => void s.setMode(s.mode === "pinned" ? "popup" : "pinned") },
      { id: "a-mini", label: "Switch to mini bar", run: () => void s.setMode("mini") },
      { id: "a-undo", label: "Undo", hint: "Ctrl+Z", run: () => void s.undo() },
      { id: "a-backup", label: "Back up database now", run: () => void s.doBackup(true) },
      { id: "a-json", label: "Export everything as JSON", run: () => void s.exportData("json") },
      { id: "a-md", label: "Export everything as Markdown", run: () => void s.exportData("md") },
      ...THEMES.map((t): Item => ({ id: `t-${t.id}`, label: `Theme: ${t.name}`, run: () => void s.setSetting("theme", t.id) })),
    ];
    return base;
  }, [s]);

  const needle = q.trim().toLowerCase();
  const parsed = parseQuery(q);
  const taskHits = useMemo<Item[]>(() => {
    if (!needle) return [];
    const wantsDone = parsed.is.includes("done");
    return s.tasks
      .filter((t) => (wantsDone || t.status === "todo") && matchesQuery(t, parsed, s.lists, Date.now()))
      .slice(0, 8)
      .map((t): Item => ({
        id: `task-${t.id}`,
        label: t.title,
        hint: t.status === "done" ? "done" : "task",
        run: () => {
          s.setView(t.status === "done" ? { kind: "done" } : t.listId !== null ? { kind: "list", listId: t.listId } : { kind: "inbox" });
          s.setCursor(t.id);
          s.setExpanded(t.id);
        },
      }));
  }, [needle, parsed, s]);

  const results = useMemo(() => {
    if (!needle) return items.slice(0, 12);
    const cmds = hasFilters(parsed) ? [] : items.filter((it) => it.label.toLowerCase().includes(needle));
    return [...cmds, ...taskHits];
  }, [items, needle, taskHits, parsed]);

  useEffect(() => setI(0), [q]);
  useEffect(() => {
    listRef.current?.children[i]?.scrollIntoView({ block: "nearest" });
  }, [i]);

  const choose = (item?: Item) => {
    if (!item) return;
    s.setPalette(false);
    item.run();
  };

  return (
    <div className="overlay" onClick={() => s.setPalette(false)}>
      <div className="palette" role="dialog" aria-modal="true" aria-label="Command palette" onClick={(e) => e.stopPropagation()}>
        <input
          autoFocus
          aria-label="Command or task search"
          role="combobox"
          aria-expanded="true"
          aria-controls="palette-list"
          aria-activedescendant={results[i] ? `pal-${results[i].id}` : undefined}
          value={q}
          placeholder="Type a command, or search tasks (tag:work due:today priority:high)…"
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "ArrowDown") { e.preventDefault(); setI((x) => Math.min(x + 1, results.length - 1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setI((x) => Math.max(x - 1, 0)); }
            else if (e.key === "Enter") choose(results[i]);
            else if (e.key === "Escape") s.setPalette(false);
          }}
        />
        <ul ref={listRef} id="palette-list" role="listbox" aria-label="Results">
          {results.length === 0 && <li className="none">No matches</li>}
          {results.map((r, idx) => (
            <li key={r.id} id={`pal-${r.id}`} role="option" aria-selected={idx === i} className={idx === i ? "active" : ""} onMouseEnter={() => setI(idx)} onClick={() => choose(r)}>
              <span>{r.label}</span>
              {r.hint && <kbd>{r.hint}</kbd>}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
