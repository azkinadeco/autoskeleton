#!/bin/bash
# One-click offline launcher: starts the local server (if not already running) and opens the app.
# Used by "Auto Skeleton.app" on the Desktop; can also be run directly.
DIR="$(cd "$(dirname "$0")/.." && pwd)"
PORT=4173
URL="http://127.0.0.1:$PORT/"
LOG="$DIR/tools/server.log"

# Finder-launched apps get a minimal PATH, so look for node in the usual places.
NODE="$(command -v node 2>/dev/null)"
for c in "$HOME/.local/bin/node" /usr/local/bin/node /opt/homebrew/bin/node "$HOME/.volta/bin/node"; do
  [ -z "$NODE" ] && [ -x "$c" ] && NODE="$c"
done
if [ -z "$NODE" ] && [ -d "$HOME/.nvm/versions/node" ]; then
  NODE="$(ls -d "$HOME"/.nvm/versions/node/*/bin/node 2>/dev/null | tail -1)"
fi
if [ -z "$NODE" ]; then
  osascript -e 'display alert "Auto Skeleton" message "Node.js tidak ditemukan. Install Node.js dari nodejs.org lalu coba lagi."' >/dev/null 2>&1
  exit 1
fi

if ! curl -s -o /dev/null --max-time 1 "$URL"; then
  cd "$DIR" && nohup "$NODE" tools/server.js >"$LOG" 2>&1 &
  for _ in $(seq 1 50); do
    curl -s -o /dev/null --max-time 1 "$URL" && break
    sleep 0.1
  done
fi
open "$URL"
