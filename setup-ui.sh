#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
node scripts/prepare-android-messages.mjs
ui=.upstream-ui
pin=b1703bb5f48a326695e40fe0395fef8a787d099d
if [[ ! -d "$ui/.git" ]]; then
  git init -q "$ui"
  git -C "$ui" fetch --depth=1 https://github.com/panteLx/BetterShift.git "$pin"
  git -C "$ui" checkout -q --detach FETCH_HEAD
fi
test "$(git -C "$ui" rev-parse HEAD)" = "$pin"
mkdir -p "$ui/android/src/main/assets" android/src/main/assets public/android
cp components/ui/{dialog,select}.tsx "$ui/components/ui/"
cp scripts/android-* scripts/build-android-roster.mjs "$ui/scripts/"
cp "$ui/public/android/android-launchericon-192-192.png" public/android/
(
  cd "$ui"
  npm ci --ignore-scripts
  node scripts/build-android-roster.mjs
)
cp "$ui"/android/src/main/assets/{roster-import.js,server-connection.js,server-connection.css} android/src/main/assets/
