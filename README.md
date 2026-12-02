# Nook

A featherweight pop-up to-do app for Linux. Press a hotkey, capture or check off tasks, disappear.

See [docs/PLAN.md](docs/PLAN.md) for the full plan and milestones.

## Develop

Linux system libraries (Debian/Ubuntu/Mint):

```bash
sudo apt install -y build-essential curl wget file libwebkit2gtk-4.1-dev libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev
```

Then:

```bash
npm install
npm run tauri dev
```

Default hotkey: `Ctrl+Alt+Space`. `Esc` hides the window.
