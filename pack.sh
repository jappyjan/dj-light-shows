#!/bin/bash
# Builds dist/DadLights.zip: the app plus Node and all parts for Intel and Apple Silicon Macs.
# The other Mac needs no installs and no internet.
set -euo pipefail
cd "$(dirname "$0")"
NODE=v22.24.0 # Node 22 because it still runs on macOS 11; Node 24 needs 13.5
work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
app="$work/DadLights"
mkdir -p "$app/runtime" dist
cp -R src public rig.json README.md package.json package-lock.json start.command demo.command "$app/"

curl -fsS "https://nodejs.org/dist/$NODE/SHASUMS256.txt" -o "$work/sums"
fetch() { # $1 = name on nodejs.org and npm, $2 = name in `uname -m`
  local tar="node-$NODE-darwin-$1.tar.gz"
  curl -fsS "https://nodejs.org/dist/$NODE/$tar" -o "$work/$tar"
  (cd "$work" && grep " $tar\$" sums | shasum -a 256 -c - && tar xzf "$tar")
  cp "$work/node-$NODE-darwin-$1/bin/node" "$app/runtime/node-$2"
  cp "$work/node-$NODE-darwin-$1/LICENSE" "$app/runtime/node-LICENSE-$2"
  mkdir "$work/parts-$1"; cp package.json package-lock.json "$work/parts-$1/"
  (cd "$work/parts-$1" && npm ci --os=darwin --cpu="$1" --ignore-scripts --no-fund --no-audit --silent)
}
fetch arm64 arm64 & a=$!
fetch x64 x86_64 & b=$!
wait $a; wait $b

cp -R "$work/parts-arm64/node_modules" "$app/"
cp -R "$work/parts-x64/node_modules/@node-usb/usb-darwin-x64" "$app/node_modules/@node-usb/"
find "$app/node_modules/@julusian/midi/prebuilds" -mindepth 1 -maxdepth 1 ! -name 'midi-darwin-*' -exec rm -rf {} +

rm -f dist/DadLights.zip
(cd "$work" && zip -qryX DadLights.zip DadLights)
mv "$work/DadLights.zip" dist/
ls -lh dist/DadLights.zip
