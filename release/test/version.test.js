import assert from "node:assert/strict";
import { test } from "node:test";
import { addToChangelog, nextVersion, notes } from "../src/version.js";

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

test("the notes list what changed in the app, in plain words, and nothing else", () => {
  const text = notes(
    commits(
      "feat: sort by distance\n\nWith a longer story.",
      "fix(app): keep the photo",
      "feat(app)!: iPhone calendars show your visits",
      "feat(server): accounts",
      "fix(place-data)!: towns",
      "ci: x",
      "Merge pull request #1 from a/b",
    ),
  );
  assert.equal(
    text,
    "### New\n\n- Sort by distance\n- iPhone calendars show your visits\n\n### Fixed\n\n- Keep the photo\n",
  );
});

test("a version always has some notes", () => {
  assert.equal(notes(commits("refactor!: a new shape")), "Small improvements.\n");
});

test("the changelog keeps every earlier version, below the new one", () => {
  const before = "# What's new in TasteDiary\n\n## 1.0.0 (2026-12-23)\n\nThe first version.\n";
  const after = addToChangelog(before, "1.1.0", "2026-12-24", "### New\n\n- A map\n");
  assert.equal(
    after,
    "# What's new in TasteDiary\n\n## 1.1.0 (2026-12-24)\n\n### New\n\n- A map\n\n## 1.0.0 (2026-12-23)\n\nThe first version.\n",
  );
  assert.throws(() => addToChangelog("", "1.1.0", "2026-12-24", "x"), /doesn't start/);
});
