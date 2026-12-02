import { useEffect, useRef } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";

function App() {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const win = getCurrentWindow();

    // Esc hides the pop-up.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") void win.hide();
    };
    window.addEventListener("keydown", onKey);

    // Focus the add box every time the window is shown.
    const unlisten = win.onFocusChanged(({ payload: focused }) => {
      if (focused) inputRef.current?.focus();
    });

    inputRef.current?.focus();
    return () => {
      window.removeEventListener("keydown", onKey);
      void unlisten.then((fn) => fn());
    };
  }, []);

  const today = new Date().toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
  });

  return (
    <main className="app">
      <header>
        <h1>Today</h1>
        <span className="date">{today}</span>
      </header>
      <input ref={inputRef} className="add" placeholder="Add a task…" />
      <div className="empty">Nothing here yet.<br />Tasks arrive in the next milestone.</div>
      <div className="hint">Ctrl+Alt+Space to toggle · Esc to hide</div>
    </main>
  );
}

export default App;
