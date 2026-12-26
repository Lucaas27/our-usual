#!/usr/bin/env bash
# Builds the app for a simulated iPhone and prints where it is: build.sh COMMIT VERSION
#
# It is built as for people, with its code inside. The one difference is the server: an address on
# this Mac where nothing answers. A build is kept, and made again only when something in it changed.
set -euo pipefail

commit="$1"
version="$2"
nowhere="http://127.0.0.1:1"
# Add one when a change below makes a different app, so that kept ones aren't used.
recipe=1

here="$(cd "$(dirname "$0")" && pwd)"
kept="${TASTEDIARY_SIMULATOR_CACHE:-$HOME/Library/Caches/tastediary-simulator}"
export LANG=en_US.UTF-8 EXPO_NO_TELEMETRY=1

cd "$here/../.."
# Tests and these scripts aren't in the app, so changing one doesn't need another build.
key="$({
  git ls-tree -r "$commit" -- app | grep -vE $'\tapp/(test|simulator)/'
  echo "$recipe $version $nowhere $(uname -m)"
  xcodebuild -version
} | shasum -a 256 | cut -c1-16)"
app="$kept/apps/$version-$key/TasteDiary.app"
if [ -d "$app" ]; then
  echo "Using the build of $version made earlier" >&2
  echo "$app"
  exit
fi

mkdir -p "$kept/apps"
if ! mkdir "$kept/building" 2> /dev/null; then
  echo "Another build is running. If not, delete $kept/building" >&2
  exit 1
fi
finish() {
  local status=$?
  rm -rf "$kept/building"
  [ "$status" = 0 ] && return
  tail -40 "$kept/build.log" >&2
  echo "The build failed. All of it is in $kept/build.log" >&2
}
trap finish EXIT
# Always the same folder, so that what was compiled for one version can be reused for the next.
source="$kept/building/source"
mkdir "$source"
git archive "$commit" app | tar -x -C "$source"
cd "$source/app"

echo "Building $version, which takes several minutes" >&2
{
  npm ci --loglevel=error
  # Not `npm version`, because Expo reads this file.
  jq --arg version "$version" '.expo.version = $version' app.json > app.json.new
  mv app.json.new app.json
  npx expo prebuild --platform ios --no-install
  # Read only by the step that packs the app's code. Metro remembers addresses it has packed before,
  # so it gets a folder of its own, away from every other build on this Mac.
  mkdir "$kept/building/tmp"
  cat > ios/.xcode.env.local << END
export NODE_BINARY="$(command -v node)"
export EXPO_PUBLIC_SERVER="$nowhere"
export TMPDIR="$kept/building/tmp"
END
  pod install --project-directory=ios
  xcodebuild build -quiet \
    -workspace ios/TasteDiary.xcworkspace -scheme TasteDiary -configuration Release \
    -destination "generic/platform=iOS Simulator" -derivedDataPath "$kept/building/xcode" \
    ARCHS="$(uname -m)" GCC_WARN_INHIBIT_ALL_WARNINGS=YES SWIFT_SUPPRESS_WARNINGS=YES \
    COMPILATION_CACHE_ENABLE_CACHING=YES COMPILATION_CACHE_CAS_PATH="$kept/compiled"
} > "$kept/build.log" 2>&1

built="$kept/building/xcode/Build/Products/Release-iphonesimulator/TasteDiary.app"
# Made-up visits may never reach a real server.
if ! grep -aqF "$nowhere" "$built/main.jsbundle" ||
  grep -aqE "tastediary[a-z-]*\.[a-z.]*\.dev" "$built/main.jsbundle"; then
  echo "This build would use a real server" >> "$kept/build.log"
  exit 1
fi
mkdir "$(dirname "$app")"
mv "$built" "$app"
echo "$app"
