#!/usr/bin/env bash
# Removes the LIFE OS background server and installed files. Your data lives in the browser and is NOT deleted.
set -euo pipefail
LABEL="com.lifeos.server"
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
rm -f "$HOME/Library/LaunchAgents/$LABEL.plist"
rm -rf "$HOME/Library/Application Support/LIFE OS"
echo "✓ LIFE OS server removed. Remove the Dock app by dragging it out of the Dock (export a backup first if you want your data)."
