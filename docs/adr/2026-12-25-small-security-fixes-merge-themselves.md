# Small security fixes merge themselves

## Decision

- Dependabot opens a pull request when a package we use has a known security problem and a fix. It doesn't open one for every new version.
- GitHub's own actions are pinned to a commit in the workflows. GitHub names no security problems for those, so Dependabot offers their new versions once a month, in one pull request that waits for Lucas.
- A small fix merges by itself once every check passes. Small means that the first number of the version stays the same, or the first two before 1.0.
- The rest wait for Lucas, and are assigned to them: bigger steps, failed checks, changes to `app/package.json` or to a workflow.
- A merged fix deploys like any other merge: the test server first, then the live one if the first is healthy. If that fails, an issue is opened for Lucas.
- The job that merges runs from `main`, and runs nothing from the pull request.

## Why

A fix that waits for someone to notice it leaves the hole open. The checks and the test server catch most bad updates, and a server can go back to an older version. Fixes in the app reach nobody until the next TestFlight build, which is started by hand.

## Rejected

- **GitHub's own auto-merge.** A merge made with a workflow's token starts no other workflow, so a server fix would sit on `main` without being deployed.
- **Merging every new version.** More changes and more risk, for no known problem.
- **Letting `app/package.json` update itself.** Expo chooses which versions fit together.
