# Putting the app on an iPhone with TestFlight

1. Merge to `main` and wait for its checks.
2. Test the real app on a simulated iPhone, as below.
3. On GitHub, open Actions, TestFlight, **Run workflow** on `main`. Or run `gh workflow run testflight.yml`.
4. Apple processes the build, usually within half an hour, then it shows in the TestFlight app.

Compiling is the slow part, at about 16 minutes. The build keeps what it compiled and reuses it, which takes about 4. It only does so if every package is exactly the same, so the first build after any package changes is a slow one. So is one after about a week without builds, because GitHub deletes the saved files.

## Before each build

On a Mac, with the latest `main`, in `app/`:

```bash
npm run test:upgrade
npm run test:main-path
```

- **`test:upgrade`** logs a visit with a photo in the last released version, installs this one over it, and checks that everything is still there. Never skip it: a database step that goes wrong on people's phones can't be taken back.
- **`test:main-path`** starts with an empty app. It logs a visit with a photo, starts the app again, finds the visit, changes it and deletes it.

Each makes a simulated iPhone of its own, "TasteDiary robot", and deletes it at the end. They refuse to touch any other. Nobody is signed in and the app is built without a server, so the made-up visits never leave the Mac. When one fails, it says where its pictures and logs are.

The first run builds the app twice, which takes a while. Builds are kept in `~/Library/Caches/tastediary-simulator`, so later runs build only what changed. Delete that folder at any time, when no test is running.

When a screen on the main path changes, change its steps in `app/simulator/` in the same pull request.

They don't run on GitHub. Its machines would have to build both versions for a simulator, on top of the build for TestFlight, and a simulated iPhone on a busy machine sometimes fails for no reason. That would hold up urgent fixes.

### Hidden details in photos

Do this after each update of `expo-image-manipulator` or `expo-image-picker`. It proves what the privacy page says: that a photo loses its location and other hidden details before it is saved. `ID` is a simulated iPhone with nothing in it that matters, and the app from `app/simulator/build.sh`. In `app/`:

1. Make six test photos and put them on it. They have a made-up location, camera, date, name, caption and thumbnail inside, and the command stops if they don't.

   ```bash
   swift simulator/photo-details.swift make /tmp/test-photos
   xcrun simctl addmedia ID /tmp/test-photos/*
   ```

2. In the app, log a visit with all six, and save it. If someone is signed in, choose one as their profile photo too. The app says there is no connection, but by then it has made its copies.
3. Look for those details in everything the app keeps:

   ```bash
   swift simulator/photo-details.swift find "$(xcrun simctl get_app_container ID com.tastediary.app data)"
   ```

It must list six photos, each "clean". Anything else it names is a hidden detail that was kept.

### Installing Maestro

Maestro taps through the app. The tests need the version named in `app/simulator/run.sh`, and Java 17 or later (`brew install openjdk`). No account is needed, and the tests switch off its usage reports.

1. Download it and check it. The two long codes must be the same:

   ```bash
   gh release download cli-2.14.0 --repo mobile-dev-inc/maestro --dir maestro-download
   cd maestro-download && cat checksums_sha256.txt && shasum -a 256 maestro.zip
   ```

2. Unpack it with `unzip maestro.zip`, and move what is in the `maestro` folder to `~/.maestro`.

## Crashes

Look before each new build, and a day or two after it. Apple collects crashes from people who agreed to share them, so none here doesn't prove that there were none.

- **From testers:** App Store Connect, TasteDiary, TestFlight, then **Crashes** under Feedback. It can hold a tester's own words too.
- **From everyone:** Xcode, Window, Organizer, **Crashes**, with TasteDiary and the version chosen at the top. It needs an Xcode signed in to the same Apple team. A report can take a day to show.

A mistake in a screen's code no longer closes the app, so it isn't in these reports. The person sees "Something went wrong" instead. The next time the app opens after that, or after an error that closed it, it offers to send us the details. They come by email, like any message from Contact us, and only if the person says yes. They hold the kind of error, the versions, and the names and positions of the functions it was in.

## Versions

Nobody sets these by hand.

- **Version**, like `1.1.0`: worked out from the commits since the last version. `AGENTS.md` has the rules. If nothing in the app changed, it stays the same. The `version` in `app/app.json` is only used on your own computer.
- **Build number**, like `12.1`: the run's number and attempt, so it is new every time.

Once Apple has the app, GitHub adds the version's notes to [`CHANGELOG.md`](../CHANGELOG.md), tags that commit, and publishes the same notes under [Releases](https://github.com/Lucaas27/tastediary/releases). Run `git pull` afterwards, because `main` has one more commit.

The notes come from the `feat` and `fix` summaries, so they are ready to paste into **What's New** in the App Store. Apple has no such box for an app's very first version there. Nothing sends them to Apple yet.

## What signs it

These live in the `testflight` environment on GitHub, which only `main` can use:

| Secret | What it is |
|---|---|
| `IOS_CERTIFICATE_P12`, `IOS_CERTIFICATE_PASSWORD` | The Apple Distribution certificate and its private key |
| `IOS_PROVISIONING_PROFILE` | The profile named `TasteDiary App Store`, for `com.tastediary.app` |
| `IOS_SHARE_PROVISIONING_PROFILE` | The profile named `TasteDiary Share App Store`, for `com.tastediary.app.share`, the part in the share sheet |
| `APP_STORE_CONNECT_KEY`, `APP_STORE_CONNECT_KEY_ID`, `APP_STORE_CONNECT_ISSUER_ID` | The key that uploads, with App Manager access |
| `RELEASE_DEPLOY_KEY` | The deploy key that adds the notes to `main`. Only this key may push there without a pull request |

The certificate and profiles last a year. Make new ones on Apple's site before then, and replace the secrets. A new capability, such as Sign in with Apple, needs a new profile too. The steps for Associated Domains are in [our own address](our-own-address.md#signing-the-app). Builds already on the App Store keep working.

### The part in the share sheet

"Save a place from any app" is a small app of its own inside ours, so Apple wants an identifier and a profile for it too. The two hand over what was shared through an App Group. Set up once, at [Certificates, Identifiers & Profiles](https://developer.apple.com/account/resources), before the first build that has it:

1. **Identifiers**, choose **App Groups** at the top right, **+**: the description `TasteDiary` and the identifier `group.com.tastediary.app`.
2. **Identifiers**, `com.tastediary.app`: tick **App Groups**, **Configure**, choose that group, then save. Apple warns that the app's profile stops being valid, which step 4 puts right.
3. **Identifiers**, **+**, **App IDs**, **App**: the description `TasteDiary Share` and the explicit bundle ID `com.tastediary.app.share`. Tick **App Groups**. After registering it, open it again, **Configure**, and choose the same group.
4. **Profiles**, `TasteDiary App Store`, **Edit**, then save and download it. Keep its name.
5. **Profiles**, **+**, **App Store Connect** under Distribution: the app ID `com.tastediary.app.share`, the same Apple Distribution certificate, and the name `TasteDiary Share App Store`. Download it.
6. In the `testflight` environment on GitHub, replace `IOS_PROVISIONING_PROFILE` with the first file and add `IOS_SHARE_PROVISIONING_PROFILE` with the second, both as base64 (`base64 -i <file>`).

The workflow's last checks stop a build where the two don't share the group.

The deploy key doesn't run out. To replace it, delete `TestFlight release notes` under Settings, Deploy keys, add a new one with write access, and put its private half in the secret.
