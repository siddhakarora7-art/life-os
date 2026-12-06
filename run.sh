#!/usr/bin/env bash
# LIFE OS launcher — uses the Node.js at ~/.local/node if present.
set -euo pipefail
cd "$(dirname "$0")"
[ -x "$HOME/.local/node/bin/node" ] && export PATH="$HOME/.local/node/bin:$PATH"
[ -d node_modules ] || npm install
case "${1:-dev}" in
  dev)     exec node node_modules/vite/bin/vite.js --port 5199 ;;
  build)   npx tsc -p tsconfig.json --noEmit && exec node node_modules/vite/bin/vite.js build ;;
  preview) exec node node_modules/vite/bin/vite.js preview --port 5200 ;;
  test)    exec npx vitest run ;;
  install) exec bash scripts/install-mac.sh ;;      # build + install/update the Mac app (http://localhost:4747)
  uninstall) exec bash scripts/uninstall-mac.sh ;;
  *) echo "usage: ./run.sh [dev|build|preview|test|install|uninstall]"; exit 1 ;;
esac
