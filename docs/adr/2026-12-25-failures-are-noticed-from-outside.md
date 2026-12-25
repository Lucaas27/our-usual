# Failures are noticed from outside

## Decision

- GitHub asks the live server's `/health` about every ten minutes. When it fails six times in a row within about two minutes, an issue is opened for Lucas. It closes itself later.
- `/health` answers well only if the database, the places and the photos can all be reached.
- Cloudflare emails when our own code logs 5 errors in 15 minutes.
- Request logs, traces and Cloudflare's "issues" stay off.

## Why

A server that is down can't report itself, and neither can Cloudflare if the trouble is there. One issue gives one email when it starts and one when it ends, however long it lasts.

Request logs would record which square of the map someone asked for. Counting our own error lines needs none of that.

## Rejected

- **A failing workflow as the alert.** GitHub would email every ten minutes until it is fixed.
- **An outside monitoring service.** Faster and more exact, but one more company and account, for a gain of a few minutes.
- **Emails from the server itself.** They would stop exactly when they are needed most.
