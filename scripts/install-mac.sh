#!/usr/bin/env bash
# Installs (or updates) LIFE OS as a local app: build → copy to Application Support → login LaunchAgent.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -x "$HOME/.local/node/bin/node" ] && export PATH="$HOME/.local/node/bin:$PATH"
NODE="$(command -v node)"
APP="$HOME/Library/Application Support/LIFE OS"
LABEL="com.lifeos.server"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
PORT="${LIFEOS_PORT:-4747}"

echo "→ Building…"
[ -d node_modules ] || npm install
npx tsc -p tsconfig.json --noEmit
node node_modules/vite/bin/vite.js build >/dev/null

echo "→ Installing to $APP"
mkdir -p "$APP"
rm -rf "$APP/app.new" && cp -R dist "$APP/app.new"
rm -rf "$APP/app" && mv "$APP/app.new" "$APP/app"
cp scripts/serve.mjs "$APP/serve.mjs"
cp scripts/uninstall-mac.sh "$APP/uninstall.sh" && chmod +x "$APP/uninstall.sh"
rm -rf dist

echo "→ Registering login item ($LABEL)"
mkdir -p "$HOME/Library/LaunchAgents"
cat > "$PLIST" <<PL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array><string>$NODE</string><string>$APP/serve.mjs</string></array>
  <key>EnvironmentVariables</key><dict><key>LIFEOS_PORT</key><string>$PORT</string></dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ProcessType</key><string>Background</string>
  <key>StandardOutPath</key><string>$APP/server.log</string>
  <key>StandardErrorPath</key><string>$APP/server.log</string>
</dict></plist>
PL
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"

for i in $(seq 1 20); do curl -fs "http://localhost:$PORT/" >/dev/null && break; sleep 0.3; done
curl -fs "http://localhost:$PORT/manifest.webmanifest" >/dev/null && echo "✓ LIFE OS is running at http://localhost:$PORT" || { echo "✗ Server did not start — see $APP/server.log"; exit 1; }
