# GitHub builds and signs the iPhone app, in two separate parts

## Decision

- GitHub's own Mac machines build the app for TestFlight, started by hand from `main`.
- One part builds without any secret. A second signs and uploads what the first made, and runs only Apple's tools.
- The app is signed with its own certificate and profile. The upload key has App Manager access, never Admin.
- The secrets belong to a GitHub environment that only `main` can use.

## Why

Building runs code from many outside packages, and this repository is public. Keeping the keys away from that code means that one bad package can't take them. GitHub's machines cost nothing for a public repository.

## Rejected

- **Expo's cloud builds.** Paid beyond a small allowance, and another company would hold the signing keys.
- **Letting Xcode manage signing in the cloud.** One key instead of three things to renew, but in practice that key needs Admin access to the whole Apple account.
- **A build on every merge.** Most merges aren't worth a new version on people's phones. Easy to add later.
