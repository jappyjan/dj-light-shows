#!/bin/bash
# Starts the Art-Net viewer in the Terminal. Programs in the Terminal may always use the local network.
cd "$(dirname "$0")/files" || exit 1
xattr -dr com.apple.quarantine . 2>/dev/null
exec ./node artnet-viewer.js
