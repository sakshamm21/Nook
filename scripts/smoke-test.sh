#!/usr/bin/env bash
# End-to-end smoke test for the built binary under a virtual X11 display.
# usage: scripts/smoke-test.sh path/to/nook
# needs: Xvfb, openbox, xdotool, dbus-launch
set -euo pipefail

BIN="${1:?usage: smoke-test.sh path/to/nook}"
WORK="$(mktemp -d)"
export DISPLAY=:97
export HOME="$WORK/home"
# CI runners may define XDG_* dirs; pin them inside the throw-away home
export XDG_CONFIG_HOME="$HOME/.config" XDG_DATA_HOME="$HOME/.local/share" XDG_CACHE_HOME="$HOME/.cache"
mkdir -p "$HOME"

cleanup() { pkill -P $$ || true; pkill -x nook || true; pkill -x Xvfb || true; }
trap cleanup EXIT

fail() { echo "SMOKE FAIL: $*" >&2; echo "--- app log"; cat "$WORK/nook.log" >&2 || true; exit 1; }
wait_for() { # wait_for <seconds> <description> <command...>
  local t=$1 d=$2; shift 2
  for _ in $(seq "$t"); do "$@" >/dev/null 2>&1 && return 0; sleep 1; done
  echo "--- files under \$HOME:" >&2; find "$HOME" -maxdepth 4 -not -path '*/.cache/*' 2>/dev/null | head -30 >&2
  fail "timed out waiting for: $d"
}
visible() { [ -n "$(xdotool search --onlyvisible --name '^Nook$' 2>/dev/null)" ]; }

Xvfb "$DISPLAY" -screen 0 1280x800x24 >"$WORK/xvfb.log" 2>&1 &
sleep 2
openbox >"$WORK/openbox.log" 2>&1 &
sleep 1

dbus-launch --exit-with-session "$BIN" >"$WORK/nook.log" 2>&1 &

wait_for 40 "database to be created" test -f "$HOME/.config/dev.nook.app/nook.db"
sleep 3
visible && fail "window should start hidden"

xdotool key ctrl+alt+space
wait_for 10 "window to appear after the hotkey" visible
echo "ok: hotkey shows the window"

# type a task and wait for it to be stored
sleep 1
xdotool type --delay 30 "smoke test task tomorrow 5pm !high #ci"
xdotool key Return
wait_for 10 "the task to be saved" bash -c "sqlite3 '$HOME/.config/dev.nook.app/nook.db' \"select title from tasks where title='smoke test task'\" | grep -q smoke"
echo "ok: quick-add stores a parsed task"

# Esc first clears the add box if it still holds text, then hides: press until hidden
hidden=false
for _ in $(seq 8); do
  xdotool key Escape
  sleep 1
  if ! visible; then hidden=true; break; fi
done
$hidden || fail "Esc did not hide the window"
echo "ok: Esc hides the window"

# --- phase 2: a saved custom hotkey must survive a restart, and the default must stay dead
pkill -x nook || true
sleep 2
DB="$HOME/.config/dev.nook.app/nook.db"
sqlite3 "$DB" "insert into settings (key, value) values ('hotkey', 'Ctrl+Shift+J') on conflict(key) do update set value = excluded.value"
dbus-launch --exit-with-session "$BIN" >"$WORK/nook2.log" 2>&1 &
sleep 8
xdotool key ctrl+alt+space
sleep 1.5
visible && fail "the old hotkey (Ctrl+Alt+Space) still shows the window after the hotkey was changed"
xdotool key ctrl+shift+j
wait_for 10 "the saved hotkey (Ctrl+Shift+J) to show the window" visible
echo "ok: a saved hotkey replaces the default after a restart"

if grep -qi "panic" "$WORK/nook.log" "$WORK/nook2.log"; then fail "app panicked"; fi
echo "SMOKE PASS"
