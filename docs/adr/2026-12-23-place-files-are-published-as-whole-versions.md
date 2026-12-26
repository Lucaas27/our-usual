# Place files are published as whole versions that never change

## Decision

- Each month's places are uploaded next to the old ones as a new, complete version. A small pointer names the current version and is switched last, after every file has been checked.
- A published file is never changed or replaced. A fix is a new version.
- Older versions are kept, so going back means moving the pointer.
- Our own server hands the files out. The bucket itself isn't public.
- The server keeps no record of which square was asked for, because that says roughly where someone is. Cloudflare's own request logs, traces and issue reports stay off for the whole server, since they can't be turned off for one address. Our own error logs stay on, but a failed square isn't logged at all.

## Why

A failed or bad upload must never reach a phone, and nobody is watching when the monthly job runs. Because a file never changes, phones and caches can keep it for good, and a phone never mixes two months in one square.

## Rejected

- **Replacing the files in place.** Fewer files, but a failure halfway leaves a mix of old and new, and there's no way back.
- **Uploading only the squares that changed.** Overture touches most squares each month, and a full upload uses under 2% of the free monthly allowance.
- **Caching the files on the server.** Looked at again on 26 December 2026. The files must stay on `workers.dev`, and nothing there makes a request cheaper:
  - [Workers Cache](https://developers.cloudflare.com/workers/cache/) works there, but an answer from it [counts as a request](https://developers.cloudflare.com/workers/cache/#pricing) all the same. For the whole server, it would also keep private lists and visits wherever one header is missing, and answer for map squares on our own address, because it [ignores the host](https://developers.cloudflare.com/workers/cache/cache-keys/). For the place files alone, behind the rest of the server, each square would count as two requests.
  - The [Cache API](https://developers.cloudflare.com/workers/runtime-apis/cache/) is only said to work on a domain of our own, and never saves a request.
  - Memory in the server [may go at any time and isn't shared](https://developers.cloudflare.com/workers/reference/how-workers-works/), so few squares would be found there.

  All of these save only storage reads, which aren't what runs out. The free plan allows [100,000 requests a day](https://developers.cloudflare.com/workers/platform/limits/#daily-requests) and [10 million reads a month](https://developers.cloudflare.com/r2/pricing/#free-tier). A request for a place file reads at most twice, so a whole month at the limit for requests is about 6 million reads. The phone saves requests instead: it keeps the squares it has, and never asks for one that is already on its way. Look again if place files move off `workers.dev`, or if cached answers stop counting.
