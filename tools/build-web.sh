#!/bin/bash
# Builds the web version into docs/app/ (or $OUT) (GitHub Pages serves it at https://spartangod150.github.io/scaffold/app/).
# The page is the same ui/ code the apps use; web/ adds what a browser needs (storage, sync, reminders, install).
set -euo pipefail
#   tools/build-web.sh [source-dir]     source-dir: a copy of the repo to build from (default: this one)
cd "$(dirname "$0")/.."
ROOT=$(pwd); SRC="${1:-$ROOT}"
OUT="${OUT:-$ROOT/docs/app}"; V=$(tr -d ' \n' < "$SRC/VERSION")
rm -rf "$OUT"; mkdir -p "$OUT"
for f in engine gbridge calsync pair app; do cp "$SRC/ui/$f.js" "$OUT/$f.js"; done
cp "$SRC/ui/styles.css" "$OUT/"
for f in index.html manifest.webmanifest config.js websync.js web-host.js; do cp "$SRC/web/$f" "$OUT/"; done
sed "s/__VERSION__/$V/" "$SRC/web/sw.js" > "$OUT/sw.js"
echo "window.SCAFFOLD_WEB_VERSION = '$V';" > "$OUT/version.js"
for s in 180 192 512; do sips -z $s $s "$ROOT/docs/icon.png" --out "$OUT/icon-$s.png" >/dev/null; done
echo "web build $V → $OUT"
