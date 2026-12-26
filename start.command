#!/bin/bash
# Double-click to start. Pass --demo (or use demo.command) to run with a simulated Denon.
cd "$(dirname "$0")" || exit 1

# The zip made by pack.sh brings its own Node and parts for both kinds of Mac.
bundled="$PWD/runtime/node-$(uname -m)"
if [ -x "$bundled" ]; then
  # macOS marks files that came by AirDrop or download and would block the bundled Node. Only this folder is unmarked.
  xattr -dr com.apple.quarantine "$PWD" 2>/dev/null
  exec "$bundled" src/main.js "$@"
fi

if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 22 ]; then
  echo "Dad Lights needs Node.js 22 or newer. Opening the download page: install the LTS version, then start this again."
  open "https://nodejs.org/en/download"
  exit 1
fi
# Also reinstalls when the folder was copied from a Mac with a different chip.
if ! node -e "import('usb').then(() => import('@julusian/midi')).then(() => process.exit(0), () => process.exit(1))" 2>/dev/null; then
  echo "First start: downloading parts (needs internet once)..."
  npm ci --no-fund --no-audit || exit 1
fi
exec node src/main.js "$@"
