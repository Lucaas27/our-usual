#!/usr/bin/env bash
# Copies a database to the locked bucket: ./backup.sh live, or ./backup.sh test to try it out.
# The log is public, so it never says what is in the database, not even how much.
set -euo pipefail

case "${1:-}" in
  test) database=b63a076c-76b6-44a3-a39d-26a33e82ad33 ;;
  live) database=b1394878-f347-4886-b7c2-0fd716cec4f5 ;;
  *)
    echo "Say which database: test or live" >&2
    exit 2
    ;;
esac
account="$CLOUDFLARE_ACCOUNT_ID"
api="https://api.cloudflare.com/client/v4/accounts/$account"
name="$1/$(date -u +%Y-%m-%d-%H%M).sql.gz"
file="https://$account.r2.cloudflarestorage.com/tastediary-backups/$name"

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
fail() {
  echo "::error::No copy was made: $1"
  exit 1
}

# From a file only this job can read, so that the key is never on a command line.
umask 077
printf 'header = "Authorization: Bearer %s"\n' "$CLOUDFLARE_API_TOKEN" > "$work/api"
ask() { curl --fail --silent --show-error --max-time 60 --config "$work/api" "$@"; }

# The database answers nobody while it is copied, so this runs at night.
body='{"output_format":"polling"}'
address=""
for _ in {1..60}; do
  answer="$(ask --json "$body" "$api/d1/database/$database/export")" || fail "Cloudflare refused"
  address="$(jq -r '.result.result.signed_url // .result.signed_url // empty' <<< "$answer")"
  [ -n "$address" ] && break
  [ "$(jq -r '.result.status // empty' <<< "$answer")" = error ] && fail "the export went wrong"
  body="$(jq -c '{output_format: "polling", current_bookmark: .result.at_bookmark}' <<< "$answer")"
  sleep 2
done
[ -n "$address" ] || fail "the export never finished"
curl --fail --silent --show-error --max-time 600 --output "$work/copy.sql" "$address" || fail "it couldn't be fetched"

# A copy that can't be read back is worse than none, because nobody would look for another.
sqlite3 "$work/copy.db" < "$work/copy.sql" || fail "it doesn't load"
[ "$(sqlite3 "$work/copy.db" "PRAGMA integrity_check")" = ok ] || fail "it is damaged"
steps="$(find "$(dirname "$0")/migrations" -name '*.sql' | wc -l)"
[ "$(sqlite3 "$work/copy.db" "SELECT count(*) <= $steps AND count(*) > 0 FROM d1_migrations")" = 1 ] || fail "it isn't complete"
sqlite3 "$work/copy.db" "SELECT count(*) FROM people, diary LIMIT 1" > /dev/null || fail "tables are missing"

# R2 takes an ordinary Cloudflare key at this address: its ID, and its value hashed.
id="$(ask "$api/tokens/verify" | jq -er .result.id)" || fail "Cloudflare doesn't know the key"
secret="$(printf %s "$CLOUDFLARE_API_TOKEN" | openssl dgst -sha256 -r | cut -d' ' -f1)"
printf 'user = "%s:%s"\naws-sigv4 = "aws:amz:auto:s3"\n' "$id" "$secret" > "$work/r2"
bucket() { curl --fail --silent --show-error --max-time 600 --config "$work/r2" "$@"; }

gzip -9 "$work/copy.sql"
bucket --upload-file "$work/copy.sql.gz" --header "Content-Type: application/gzip" "$file" || fail "it couldn't be saved"
bucket --output "$work/saved" "$file" || fail "it couldn't be read back"
cmp -s "$work/copy.sql.gz" "$work/saved" || fail "what was saved is different"
echo "Saved and read back: $name"
