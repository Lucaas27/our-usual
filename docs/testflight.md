# Putting the app on an iPhone with TestFlight

1. Merge to `main` and wait for its checks.
2. On GitHub, open Actions, TestFlight, **Run workflow** on `main`. Or run `gh workflow run testflight.yml`.
3. Apple processes the build, usually within half an hour, then it shows in the TestFlight app.

Compiling is the slow part. The build keeps what it compiled from outside packages and reuses it, until a package changes or GitHub deletes it after about a week without use. The build after that is slow again.

The build number is the run's number and attempt, like `12.1`. Raise `version` in `app/app.json` after a version is released on the App Store.

## What signs it

These live in the `testflight` environment on GitHub, which only `main` can use:

| Secret | What it is |
|---|---|
| `IOS_CERTIFICATE_P12`, `IOS_CERTIFICATE_PASSWORD` | The Apple Distribution certificate and its private key |
| `IOS_PROVISIONING_PROFILE` | The profile named `TasteDiary App Store` |
| `APP_STORE_CONNECT_KEY`, `APP_STORE_CONNECT_KEY_ID`, `APP_STORE_CONNECT_ISSUER_ID` | The key that uploads, with App Manager access |

The certificate and profile last a year. Make new ones on Apple's site before then, and replace the secrets. A new capability, such as Sign in with Apple, needs a new profile too. Builds already on the App Store keep working.
