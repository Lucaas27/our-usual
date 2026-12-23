// Works out the app's version for a TestFlight build. It changes nothing.
// Prints `version` and `new` for GitHub Actions, and writes the release notes to the file named.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { nextVersion, notes } from "./version.js";

const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();

const last = git("describe", "--tags", "--abbrev=0", "--match", "v[0-9]*").slice(1);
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

const [file] = process.argv.slice(2);
if (file) writeFileSync(file, next ? await notes(last, next, commits) : "");
