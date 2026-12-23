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
- **Caching every answer in front of the server.** It would also apply to private lists and visits, where one missing header would show them to someone else. The free allowance is ample without it.
