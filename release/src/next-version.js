// Works out the app's version for a TestFlight build. It changes nothing.
// Prints `version` and `new` for GitHub Actions. In the folder named, it writes the version's notes
// and the changelog with them added.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { addToChangelog, nextVersion, notes } from "./version.js";

const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();

// The highest, even if HEAD doesn't lead to it: a second build of the same commit is the same version.
const last = git("tag", "--list", "v[0-9]*", "--sort=-v:refname").split("\n")[0].slice(1);
const commits = git("log", "-z", "--format=%H%n%cI%n%B", `v${last}..HEAD`)
  .split("\0")
  .filter(Boolean)
  .map((entry) => {
    const [hash, committerDate, ...message] = entry.split("\n");
    return { hash, committerDate, message: message.join("\n").trim() };
  });

const next = await nextVersion(last, commits);
console.log(`version=${next ?? last}`);
console.log(`new=${next !== null}`);

const [folder] = process.argv.slice(2);
if (folder && next) {
  const text = notes(commits);
  const day = new Date().toISOString().slice(0, 10);
  const changelog = readFileSync(join(import.meta.dirname, "../../CHANGELOG.md"), "utf8");
  writeFileSync(join(folder, "notes.md"), text);
  writeFileSync(join(folder, "CHANGELOG.md"), addToChangelog(changelog, next, day, text));
}
