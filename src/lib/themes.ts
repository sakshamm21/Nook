export const THEMES = [
  { id: "system", name: "System (auto light/dark)" },
  { id: "light", name: "Light" },
  { id: "dark", name: "Dark" },
  { id: "midnight", name: "Midnight" },
  { id: "paper", name: "Paper" },
  { id: "sakura", name: "Sakura" },
  { id: "terminal", name: "Terminal" },
] as const;

export type ThemeId = (typeof THEMES)[number]["id"];

export const ACCENTS = ["", "#4f6bed", "#16a34a", "#e11d48", "#d97706", "#0891b2", "#9333ea"];

export function applyTheme(theme: string, accent: string): void {
  const root = document.documentElement;
  if (theme === "system" || !THEMES.some((t) => t.id === theme)) delete root.dataset.theme;
  else root.dataset.theme = theme;
  if (accent) root.style.setProperty("--accent", accent);
  else root.style.removeProperty("--accent");
}
