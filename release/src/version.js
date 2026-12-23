import { analyzeCommits } from "@semantic-release/commit-analyzer";
import { generateNotes } from "@semantic-release/release-notes-generator";
import semver from "semver";

// The version is the iPhone app's, so a change to only these parts doesn't raise it.
const elsewhere = ["server", "place-data"];
const preset = "conventionalcommits";

/** The app's next version, from the commits since its last one. Null if none of them raises it. */
export async function nextVersion(last, commits) {
  const type = await analyzeCommits(
    { preset, releaseRules: elsewhere.map((scope) => ({ scope, release: false })) },
    { cwd: import.meta.dirname, commits, logger: { log() {} } },
  );
  return type && semver.inc(last, type);
}

/** What people see in the release: the new features and fixes in the app. */
export function notes(last, next, commits) {
  const inApp = commits.filter(
    ({ message }) => !elsewhere.some((scope) => message.split(":")[0].includes(`(${scope})`)),
  );
  return generateNotes(
    { preset },
    {
      cwd: import.meta.dirname,
      commits: inApp,
      lastRelease: { gitTag: `v${last}` },
      nextRelease: { gitTag: `v${next}`, version: next },
      options: { repositoryUrl: "https://github.com/Lucaas27/tastediary" },
    },
  );
}
