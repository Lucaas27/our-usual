#!/usr/bin/env bash
# Runs the real app on a simulated iPhone that is made for it and deleted afterwards.
#   run.sh main-path  Logs a visit with a photo, starts the app again, changes the visit, deletes it.
#   run.sh upgrade    Does the first part in the last released version, then installs this one over it.
# With KEEP=yes the iPhone stays, and SIMULATOR=its-ID uses it again. No other one is ever touched.
set -euo pipefail

test="${1:-}"
case "$test" in main-path | upgrade) ;; *)
  echo "Say which: main-path or upgrade" >&2
  exit 1
  ;;
esac

here="$(cd "$(dirname "$0")" && pwd)"
kept="${TASTEDIARY_SIMULATOR_CACHE:-$HOME/Library/Caches/tastediary-simulator}"
# The iPhones made here, one ID on each line.
mine="$kept/simulators"
report="$kept/report-$test"
app_id=com.tastediary.app
maestro_version=2.14.0
maestro="${MAESTRO:-$HOME/.maestro/bin/maestro}"
export JAVA_HOME="${JAVA_HOME:-/opt/homebrew/opt/openjdk}"
# Maestro sends nothing about how it is used, and doesn't ask for newer versions of itself.
export MAESTRO_CLI_NO_ANALYTICS=true MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED=true
export MAESTRO_DISABLE_UPDATE_CHECK=true MAESTRO_DRIVER_STARTUP_TIMEOUT=180000

cd "$here/../.."
mkdir -p "$kept"
touch "$mine"

fail() {
  echo "FAILED: $*" >&2
  exit 1
}

is_mine() { [ -n "$1" ] && grep -qxF -- "$1" "$mine"; }

# Before anything slow: is it one of ours, and is everything here?
simulator="${SIMULATOR:-}"
if [ -n "$simulator" ] && ! is_mine "$simulator"; then
  fail "this script didn't make the simulator $simulator, so it won't touch it"
fi
[ -x "$maestro" ] || fail "Maestro isn't installed. See docs/testflight.md"
[ "$("$maestro" --version 2> /dev/null | tail -1)" = "$maestro_version" ] ||
  fail "this needs Maestro $maestro_version. See docs/testflight.md"

# Everything as it is in the folder now, saved or not. It goes in an index of its own, so nothing is
# staged for the next commit.
folder_now() {
  local index
  index="$(mktemp -d)"
  cp "$(git rev-parse --git-path index)" "$index/index"
  GIT_INDEX_FILE="$index/index" git add -A app
  GIT_INDEX_FILE="$index/index" git write-tree
  rm -rf "$index"
}

git fetch --quiet --tags origin || echo "Couldn't ask GitHub for the latest release" >&2
released="$(git tag --list 'v[0-9]*' --sort=-v:refname | head -1)"
[ -n "$released" ] || fail "no released version found"
number="${released#v}"
# A later version than the released one, as in a real update.
next="${number%.*}.$((${number##*.} + 1))"

new_app="$("$here/build.sh" "$(folder_now)" "$next")"
if [ "$test" = upgrade ]; then old_app="$("$here/build.sh" "$released" "$number")"; fi

flows="$(mktemp -d)"
finish() {
  rm -rf "$flows"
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

if [ -z "$simulator" ]; then
  simulator="$(xcrun simctl create "TasteDiary robot" "iPhone 17")"
  echo "$simulator" >> "$mine"
fi

# The only way this script reaches a simulator from here on.
phone() {
  local does="$1"
  shift
  is_mine "$simulator" || fail "this script didn't make the simulator $simulator"
  xcrun simctl "$does" "$simulator" "$@"
}

play() {
  is_mine "$simulator" || fail "this script didn't make the simulator $simulator"
  echo "Running $(basename "$1")" >&2
  "$maestro" --device "$simulator" test --test-output-dir "$report" --debug-output "$report" "$1" ||
    fail "$(basename "$1") stopped. Pictures and logs are in $report"
}

diary() {
  sqlite3 -readonly "$(phone get_app_container "$app_id" data)/Documents/SQLite/tastediary.db" "$1"
}

# What is in the diary, without what a new version may add to it.
entries() {
  diary "SELECT places.name, places.kind, visits.visited_on, visits.score, visits.note, photos.file
    FROM visits JOIN places ON places.id = visits.place_id
    LEFT JOIN photos ON photos.visit_id = visits.id ORDER BY visits.id, photos.position"
}

photos_on_phone() {
  find "$(phone get_app_container "$app_id" data)/Documents/photos" -type f -size +0 \
    -exec basename {} \; 2> /dev/null | sort
}

photos_in_diary() { diary "SELECT file FROM photos ORDER BY file"; }

check_photos() {
  [ -n "$(photos_in_diary)" ] || fail "no photo was saved"
  [ "$(photos_on_phone)" = "$(photos_in_diary)" ] || fail "the photos on the phone aren't the diary's"
}

rm -rf "$report"
phone bootstatus -b > /dev/null
phone uninstall "$app_id"

if [ "$test" = main-path ]; then
  phone install "$new_app"
  play "$here/log.yaml"
  check_photos
  play "$here/change-and-delete.yaml"
  [ -z "$(entries)" ] || fail "the deleted visit is still in the diary"
  [ -z "$(photos_on_phone)" ] || fail "the deleted visit's photo is still on the phone"
else
  phone install "$old_app"
  # The released version has its own screens, so it gets its own steps if it came with any.
  git show "$released:app/simulator/log.yaml" > "$flows/log.yaml" 2> /dev/null ||
    cp "$here/log.yaml" "$flows/log.yaml"
  play "$flows/log.yaml"
  check_photos
  before="$(entries)"
  phone terminate "$app_id" || true
  phone install "$new_app"
  play "$here/still-there.yaml"
  [ "$(entries)" = "$before" ] || fail "the diary isn't the same after the update"
  check_photos
  # The diary still works, not only reads.
  play "$here/change-and-delete.yaml"
fi
echo "Passed: $test"
