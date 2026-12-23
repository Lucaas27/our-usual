#!/usr/bin/env bash
# Checks the server and the app at the same time. Fails if either does.
cd "$(dirname "$0")/.." || exit 1
status=0

npm --prefix server run check & server=$!
npm --prefix app run check & app=$!

wait "$server" || { echo "FAILED: server"; status=1; }
wait "$app" || { echo "FAILED: app"; status=1; }
exit "$status"
