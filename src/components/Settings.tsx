import { useEffect, useState } from "react";
import { useStore } from "../store";
import { ACCENTS, THEMES } from "../lib/themes";
import { isAutostart, setAutostart } from "../lib/native";

const CODE_NAMES: Record<string, string> = { Space: "Space", Enter: "Enter", Tab: "Tab", Backquote: "`", Minus: "-", Equal: "=", Comma: ",", Period: ".", Slash: "/" };

/** Turns a keydown into an accelerator string such as "Ctrl+Alt+Space", or null if incomplete. */
export function acceleratorFromEvent(e: React.KeyboardEvent): string | null {
  const mods: string[] = [];
  if (e.ctrlKey) mods.push("Ctrl");
  if (e.altKey) mods.push("Alt");
  if (e.shiftKey) mods.push("Shift");
  if (e.metaKey) mods.push("Super");
  let key: string | null = null;
  if (/^Key[A-Z]$/.test(e.code)) key = e.code.slice(3);
  else if (/^Digit\d$/.test(e.code)) key = e.code.slice(5);
  else if (/^F\d{1,2}$/.test(e.code)) key = e.code;
  else if (e.code in CODE_NAMES) key = CODE_NAMES[e.code];
  if (!key || mods.length === 0) return null;
  return [...mods, key].join("+");
}

function Toggle({ label, k }: { label: string; k: string }) {
  const { settings, setSetting } = useStore();
  return (
    <label className="row2">
      <span>{label}</span>
      <input type="checkbox" checked={settings[k] === "on"} onChange={(e) => void setSetting(k, e.target.checked ? "on" : "off")} />
    </label>
  );
}

export function Settings() {
  const s = useStore();
  const { settings: st, setSetting } = s;
  const [autostart, setAuto] = useState(false);
  const [capturing, setCapturing] = useState(false);

  useEffect(() => {
    void isAutostart().then(setAuto).catch(() => undefined);
  }, []);

  return (
    <section className="settings">
      <h3>Appearance</h3>
      <label className="row2">
        <span>Theme</span>
        <select value={st.theme} onChange={(e) => void setSetting("theme", e.target.value)}>
          {THEMES.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
      </label>
      <div className="row2">
        <span>Accent</span>
        <div className="swatches">
          {ACCENTS.map((c) => (
            <button
              key={c || "default"}
              className={`swatch ${st.accent === c ? "on" : ""}`}
              style={{ background: c || "var(--accent-base)" }}
              aria-label={c ? `Accent ${c}` : "Theme default accent"}
              onClick={() => void setSetting("accent", c)}
            />
          ))}
        </div>
      </div>
      <label className="row2">
        <span>Window opacity</span>
        <input type="range" min="0.5" max="1" step="0.05" defaultValue={st.opacity} onChange={(e) => void setSetting("opacity", e.target.value)} />
      </label>

      <h3>Window</h3>
      <div className="row2">
        <span>Mode</span>
        <div className="seg">
          {(["popup", "pinned", "mini"] as const).map((m) => (
            <button key={m} className={s.mode === m ? "on" : ""} onClick={() => void s.setMode(m)}>{m === "popup" ? "Pop-up" : m === "pinned" ? "Pinned" : "Mini bar"}</button>
          ))}
        </div>
      </div>
      <div className="row2">
        <span>Opens on</span>
        <div className="seg">
          {(["left", "right"] as const).map((side) => (
            <button key={side} className={st.side === side ? "on" : ""} onClick={() => void setSetting("side", side)}>{side}</button>
          ))}
        </div>
      </div>
      <div className="row2">
        <span>Hotkey</span>
        <input
          className="hotkey"
          readOnly
          value={capturing ? "Press a combination…" : st.hotkey}
          onFocus={() => setCapturing(true)}
          onBlur={() => setCapturing(false)}
          onKeyDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (e.key === "Escape") return (e.target as HTMLInputElement).blur();
            const acc = acceleratorFromEvent(e);
            if (acc) {
              void setSetting("hotkey", acc);
              (e.target as HTMLInputElement).blur();
            }
          }}
        />
      </div>
      <label className="row2">
        <span>Start when I log in</span>
        <input
          type="checkbox"
          checked={autostart}
          onChange={(e) =>
            void setAutostart(e.target.checked)
              .then(setAuto)
              .catch((err) => s.toast(`Could not change autostart: ${String(err)}`))
          }
        />
      </label>
      <div className="row2">
        <span>Click-through</span>
        <button onClick={() => void s.toggleClickThrough()}>{s.clickThrough ? "Turn off" : "Turn on"}</button>
      </div>
      <div className="hint">Click-through lets clicks pass through the window. Turn it off from the tray menu.</div>

      <h3>Daily rhythm</h3>
      <Toggle label="Morning Top 3 and evening wrap-up" k="ritual" />
      <label className="row2">
        <span>Wrap-up from</span>
        <select value={st.wrapup_hour} onChange={(e) => void setSetting("wrapup_hour", e.target.value)}>
          {[16, 17, 18, 19, 20, 21, 22].map((h) => <option key={h} value={h}>{h}:00</option>)}
        </select>
      </label>
      <label className="row2">
        <span>Focus minutes</span>
        <input type="number" min="1" max="120" value={st.focus_min} onChange={(e) => void setSetting("focus_min", String(Math.max(1, Number(e.target.value) || 25)))} />
      </label>
      <label className="row2">
        <span>Break minutes</span>
        <input type="number" min="1" max="60" value={st.break_min} onChange={(e) => void setSetting("break_min", String(Math.max(1, Number(e.target.value) || 5)))} />
      </label>
      <Toggle label="Sounds" k="sound" />
      <Toggle label="Confetti on Top 3 wins" k="confetti" />

      <h3>Lists</h3>
      {s.lists.length === 0 && <div className="hint">No lists yet. Use + in the tab bar, or type @name when adding a task.</div>}
      {s.lists.map((l) => (
        <div className="row2" key={l.id}>
          <input
            className="listname"
            defaultValue={l.name}
            onBlur={(e) => e.target.value.trim() && e.target.value !== l.name && void s.renameList(l.id, e.target.value, l.color)}
          />
          <input type="color" value={l.color} onChange={(e) => void s.renameList(l.id, l.name, e.target.value)} aria-label={`Colour for ${l.name}`} />
          <button className="danger" onClick={() => window.confirm(`Delete list "${l.name}"? Its tasks move to the Inbox.`) && void s.removeList(l.id)}>Delete</button>
        </div>
      ))}

      <h3>Data</h3>
      <div className="row2">
        <span>Backups are kept daily (last 14)</span>
        <button onClick={() => void s.doBackup(true)}>Back up now</button>
      </div>
      <div className="row2">
        <span>Export</span>
        <div className="seg">
          <button onClick={() => void s.exportData("json")}>JSON</button>
          <button onClick={() => void s.exportData("md")}>Markdown</button>
        </div>
      </div>
    </section>
  );
}
