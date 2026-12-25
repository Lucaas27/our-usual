# Commit messages decide the app's version

## Decision

- Commits follow the Conventional Commits format, and a check on each pull request enforces it.
- Starting a TestFlight build works out the version from the commits since the last one. Merging alone never raises it.
- The version is the iPhone app's. Changes to only the server or the place data don't raise it.
- A version is tagged only after Apple has received the build.
- Its notes are plain words from the `feat` and `fix` summaries, with no links or codes, so that they can go in the App Store as they are. They go in `CHANGELOG.md` and on GitHub.
- The release adds one commit to `main`, with only the changelog. It sits right on top of the commit that was built, and carries the tag. If something was merged during the build, that commit is merged in beside it.
- The part that may write to the repository runs no code from it.

## Why

Nobody has to remember to raise a number, and the notes write themselves. Tagging last means that a tag always points to a build that reached Apple.

## Rejected

- **The whole of semantic-release.** It won't tag if `main` has moved on, which is likely while an iPhone build runs. Tagging before the build would leave versions that never arrived. We use its own parts for choosing the version and writing the notes.
- **A new version on every merge.** Most merges never reach a phone, so the numbers would skip.
- **Writing the version into `app.json`.** The tag and the changelog already say it, and nothing reads it from there.

## Changed

- **24 December 2026:** the notes now go into the repository. Before, they were only on GitHub, because adding them needs a push to `main`. The owner wants them kept with the code, and ready for the App Store. The release makes that one commit through GitHub's API, so it still runs no code from the repository.
- **25 December 2026:** `main` now takes changes only through pull requests with passing checks. GitHub can't let its own workflow token past that rule here, so the release pushes its commit with a deploy key from the `testflight` environment. It still checks out and runs nothing from the repository.
