import { invoke } from "@tauri-apps/api/core";

/** True when running inside the Tauri shell (false in a plain browser). */
export const inTauri = (): boolean => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

async function call<T = void>(cmd: string, args?: Record<string, unknown>): Promise<T | undefined> {
  if (!inTauri()) return undefined;
  try {
    return await invoke<T>(cmd, args);
  } catch (e) {
    console.warn(`nook: ${cmd} failed`, e);
    throw e;
  }
}

export const native = {
  setHotkey: (accelerator: string) => call("set_hotkey", { accelerator }),
  setSticky: (sticky: boolean) => call("set_sticky", { sticky }),
  setSide: (side: "left" | "right") => call("set_side", { side }),
  setSize: (width: number, height: number) => call("set_window_size", { width, height }),
  setOpacity: (value: number) => call("set_opacity", { value }),
  setClickThrough: (enabled: boolean) => call("set_click_through", { enabled }),
  showWindow: () => call("show_main_window"),
  prepareBackup: (label: string) => call<string>("prepare_backup", { label }),
  writeExport: (name: string, content: string) => call<string>("write_export", { name, content }),
};

export async function notify(title: string, body: string): Promise<void> {
  if (!inTauri()) return;
  try {
    const n = await import("@tauri-apps/plugin-notification");
    if (!(await n.isPermissionGranted())) {
      if ((await n.requestPermission()) !== "granted") return;
    }
    n.sendNotification({ title, body });
  } catch (e) {
    console.warn("nook: notification failed", e);
  }
}

export async function setAutostart(enabled: boolean): Promise<boolean> {
  if (!inTauri()) return false;
  const a = await import("@tauri-apps/plugin-autostart");
  if (enabled) await a.enable();
  else await a.disable();
  return a.isEnabled();
}

export async function isAutostart(): Promise<boolean> {
  if (!inTauri()) return false;
  const a = await import("@tauri-apps/plugin-autostart");
  return a.isEnabled();
}

export async function revealPath(path: string): Promise<void> {
  if (!inTauri()) return;
  const o = await import("@tauri-apps/plugin-opener");
  await o.revealItemInDir(path);
}
