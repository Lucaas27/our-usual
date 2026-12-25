#!/usr/bin/env bash
# Puts the server that was just built on Cloudflare: ./deploy.sh test, or ./deploy.sh live.
# If the new version doesn't say it is healthy within about a minute, the one before it comes back
# and this fails. Database steps stay, which is why they must also suit the old code.
set -euo pipefail
cd "$(dirname "$0")"

# Without --no-provision, a typo in a name would quietly create a new, empty database.
case "${1:-}" in
  test)
    worker=tastediary-staging
    database=b63a076c-76b6-44a3-a39d-26a33e82ad33
    deploy=(npx cf deploy --prebuilt --no-provision --mode staging)
    ;;
  live)
    worker=tastediary
    database=b1394878-f347-4886-b7c2-0fd716cec4f5
    deploy=(npx cf deploy --prebuilt --no-provision)
    ;;
  *)
    echo "Say which server: test or live" >&2
    exit 2
    ;;
esac
health="https://$worker.lucasggomees.workers.dev/health"

running() {
  npx cf workers deployments list --worker "$worker" | jq -er '.deployments[0].versions[0].version_id'
}

# Prints the version that answers, or nothing if it isn't healthy.
healthy() {
  curl --fail --silent --show-error --max-time 10 "$health" | jq -r 'select(.ok).version' || true
}

before="$(running)"
echo "Running now: $before"
# Going back to a time can land hours earlier. Going back to this name can't.
echo "Database before: $(npx cf d1 time-travel get-bookmark "$database" | jq -er .bookmark)"
npx cf d1 migrations apply "$database"

log="$(mktemp)"
new=""
if "${deploy[@]}" 2>&1 | tee "$log"; then
  new="$(sed -nE 's/.*Current Version ID: ([0-9a-f-]+).*/\1/p' "$log")"
  # The old version can go on answering for a few seconds, and that proves nothing.
  for _ in {1..12}; do
    answered="$(healthy)"
    if [ -n "$answered" ] && [ "$answered" != "$before" ]; then
      echo "Healthy: $answered"
      exit 0
    fi
    sleep 5
  done
fi

# Another pull request may have used the test server meanwhile. That one looks after itself.
now="$(running)"
if [ -n "$new" ] && [ "$now" != "$new" ] && [ "$now" != "$before" ]; then
  echo "::error::$worker is not healthy, but something newer is on it already, so it was left alone."
  exit 1
fi

echo "Not healthy. Going back to $before"
npx cf workers deployments create --worker "$worker" --strategy percentage \
  --versions "[{\"version_id\":\"$before\",\"percentage\":100}]"
for _ in {1..12}; do
  if [ "$(healthy)" = "$before" ]; then
    echo "::error::The new version of $worker was not healthy. The one before it is back and well."
    exit 1
  fi
  sleep 5
done
echo "::error::The new version of $worker was not healthy. The one before it is back, but isn't healthy either."
exit 1
