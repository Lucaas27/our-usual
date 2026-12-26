#!/usr/bin/env bash
# Measures the app with a very large, made-up diary, on a simulated iPhone of its own that is deleted
# afterwards. See docs/big-diary.md.
#   run.sh [TIMES]  How often to open the app and go through it. Three, unless you say.
# With KEEP=yes the iPhone stays, and SIMULATOR=its-ID uses it again. No other one is ever touched.
#
# The app is the one that build.sh makes of the last commit. Only its code is packed again, from the
# folder as it is now, with before.js and entry.js around it. APP=folder uses another build with the
# same libraries.
set -euo pipefail

times="${1:-3}"
here="$(cd "$(dirname "$0")" && pwd)"
kept="${TASTEDIARY_SIMULATOR_CACHE:-$HOME/Library/Caches/tastediary-simulator}"
mine="$kept/simulators"
app_id=com.tastediary.app
port="${PORT:-8790}"
address="http://127.0.0.1:$port"
work="$(mktemp -d)"
results="${RESULTS:-$kept/big-diary.jsonl}"
export EXPO_NO_TELEMETRY=1

mkdir -p "$kept"
touch "$mine"
is_mine() { [ -n "$1" ] && grep -qxF -- "$1" "$mine"; }
simulator="${SIMULATOR:-}"
if [ -n "$simulator" ] && ! is_mine "$simulator"; then
  echo "This script didn't make the simulator $simulator, so it won't touch it" >&2
  exit 1
fi

server=""
finish() {
  [ -z "$server" ] || kill "$server" 2> /dev/null || true
  rm -rf "$work"
  is_mine "$simulator" || return 0
  if [ "${KEEP:-}" = yes ]; then
    echo "Kept the simulator: SIMULATOR=$simulator" >&2
    return 0
  fi
  xcrun simctl shutdown "$simulator" 2> /dev/null || true
  xcrun simctl delete "$simulator"
  grep -vxF -- "$simulator" "$mine" > "$mine.new" || true
  mv "$mine.new" "$mine"
}
trap finish EXIT
trap 'exit 130' INT TERM

built="${APP:-$("$here/../build.sh" HEAD 1.0.0)}"
cp -Rc "$built" "$work/TasteDiary.app"
cd "$here/../.."
mkdir "$work/tmp" "$work/assets"
# Metro remembers addresses it has packed before, so it gets a folder of its own.
TMPDIR="$work/tmp" EXPO_PUBLIC_SERVER="$address" NODE_ENV=production npx expo export:embed \
  --platform ios --dev false --minify false --entry-file simulator/big-diary/entry.js \
  --bundle-output "$work/main.js" --assets-dest "$work/assets" > "$work/pack.log" 2>&1 ||
  { cat "$work/pack.log" >&2 && exit 1; }
code="$work/TasteDiary.app/main.jsbundle"
cat "$here/before.js" "$work/main.js" > "$work/whole.js"
node_modules/hermes-compiler/hermesc/osx-bin/hermesc -emit-binary -O -w -out "$code" \
  "$work/whole.js"
# Made-up visits may never reach a real server.
if ! grep -aqF "$address" "$code" || grep -aqE "tastediary[a-z-]*\.[a-z.]*\.dev" "$code"; then
  echo "This would use a real server" >&2
  exit 1
fi
cp -R "$work/assets/." "$work/TasteDiary.app/"
codesign --force --sign - --preserve-metadata=entitlements "$work/TasteDiary.app" 2> /dev/null

if [ -z "$simulator" ]; then
  simulator="$(xcrun simctl create "TasteDiary big diary" "iPhone 17")"
  echo "$simulator" >> "$mine"
fi
# The only way this script reaches a simulator from here on.
phone() {
  local does="$1"
  shift
  is_mine "$simulator" || exit 1
  xcrun simctl "$does" "$simulator" "$@"
}
phone bootstatus -b > /dev/null
: > "$results"
node "$here/server.mjs" "$port" "$results" "$simulator" &
server=$!

# play SCENARIO SIGNED-IN: opens the app, and waits until it has measured everything.
play() {
  local before
  before="$(grep -cE '"name":"(done|failed)"' "$results" || true)"
  phone terminate "$app_id" 2> /dev/null || true
  sleep 2
  phone launch "$app_id" -scenario "$1" -signedIn "$2" \
    -launchedAt "$(node -p 'Date.now()')" > /dev/null
  for _ in $(seq 600); do
    [ "$(grep -cE '"name":"(done|failed)"' "$results" || true)" = "$before" ] || return 0
    sleep 1
  done
  echo "It never finished: $1" >&2
  return 1
}
fresh() {
  phone uninstall "$app_id"
  phone install "$work/TasteDiary.app"
}
fill() {
  phone terminate "$app_id" 2> /dev/null || true
  node "$here/fill.mjs" "$(phone get_app_container "$app_id" data)/Documents" "$1"
}
say() { echo "{\"part\":\"$1\",\"load\":\"$(sysctl -n vm.loadavg)\"}" >> "$results"; }

fresh
say "an empty diary"
for _ in $(seq "$times"); do play open no; done
fill signed-in
say "signed in, everything saved"
for _ in $(seq "$times"); do play tour yes; done
fresh
play open no
fill signed-out
say "never signed in, everything still to send"
for _ in $(seq "$times"); do play tour no; done
fresh
say "signing in on a fresh install"
play restore yes
echo "Measured. All of it is in $results"
node "$here/summary.mjs" "$results"
