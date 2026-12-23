import assert from "node:assert/strict";
import { test } from "node:test";
import { nextVersion, notes } from "../src/version.js";

const commits = (...messages) =>
  messages.map((message, index) => ({
    message,
    hash: String(index).padStart(40, "0"),
    committerDate: "2026-12-23T12:00:00Z",
  }));

const cases = [
  ["a fix", ["fix: keep the photo"], "1.2.4"],
  ["a feature", ["feat: sort by distance"], "1.3.0"],
  ["the biggest change wins", ["fix(app): a", "feat(app): b", "docs: c"], "1.3.0"],
  ["a breaking change", ["feat!: new accounts"], "2.0.0"],
  ["a breaking change in the footer", ["fix: a\n\nBREAKING CHANGE: b"], "2.0.0"],
  ["nothing people would notice", ["docs: a", "ci: b", "chore: c"], null],
  ["only the server or the place data", ["feat(server): a", "fix(place-data)!: b"], null],
  ["old commits and merges", ["Merge pull request #1 from a/b", "Add a map"], null],
  ["no commits", [], null],
];
for (const [name, messages, expected] of cases) {
  test(name, async () => {
    assert.equal(await nextVersion("1.2.3", commits(...messages)), expected);
  });
}

test("the notes list what changed in the app, and nothing else", async () => {
  const text = await notes(
    "1.2.3",
    "1.3.0",
    commits("feat: sort by distance", "fix(app): keep the photo", "feat(server): accounts", "ci: x"),
  );
  assert.match(text, /1\.3\.0/);
  assert.match(text, /v1\.2\.3\.\.\.v1\.3\.0/);
  assert.match(text, /sort by distance/);
  assert.match(text, /keep the photo/);
  assert.doesNotMatch(text, /accounts|ci: x/);
});
