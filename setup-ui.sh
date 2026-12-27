#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
node scripts/prepare-android-messages.mjs
pin=712e84e31971181cc7273fa526e44ab664c992a7
# A new upstream revision gets its own build checkout. Leave older cached
# checkouts intact, including any local overlays from a previous build.
ui=".upstream-ui/$pin"
if [[ ! -d "$ui/.git" ]]; then
  git init -q "$ui"
fi
if ! git -C "$ui" rev-parse --verify HEAD >/dev/null 2>&1; then
  git -C "$ui" fetch --depth=1 https://github.com/panteLx/BetterShift.git "$pin"
  git -C "$ui" checkout -q --detach FETCH_HEAD
fi
test "$(git -C "$ui" rev-parse HEAD)" = "$pin"
mkdir -p "$ui/android/src/main/assets" android/src/main/assets public/android
node - "$pin" "$ui/package.json" >android/src/main/assets/upstream-ui.json <<'JS'
const fs = require("node:fs");
const version = JSON.parse(fs.readFileSync(process.argv[3], "utf8")).version;
console.log(JSON.stringify({repository:"panteLx/BetterShift", commit:process.argv[2], version},null,2));
JS
cp components/ui/{dialog,select}.tsx "$ui/components/ui/"
cp scripts/android-* scripts/build-android-roster.mjs "$ui/scripts/"
cp "$ui/public/android/android-launchericon-192-192.png" public/android/
(
  cd "$ui"
  npm ci --ignore-scripts
  node scripts/build-android-roster.mjs
)
cp "$ui"/android/src/main/assets/{roster-import.js,server-connection.js,server-connection.css} android/src/main/assets/
