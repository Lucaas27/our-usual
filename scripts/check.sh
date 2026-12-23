#!/usr/bin/env bash
# Checks the server, the app, the place data job and the release tools at the same time. Fails if any does.
cd "$(dirname "$0")/.." || exit 1
status=0

npm --prefix server run check & server=$!
npm --prefix app run check & app=$!
npm --prefix place-data run check & places=$!
npm --prefix release run check & release=$!

wait "$server" || { echo "FAILED: server"; status=1; }
wait "$app" || { echo "FAILED: app"; status=1; }
wait "$places" || { echo "FAILED: place-data"; status=1; }
wait "$release" || { echo "FAILED: release"; status=1; }
exit "$status"
