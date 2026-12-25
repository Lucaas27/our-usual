import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

const root = new URL("../../", import.meta.url);
const folder = new URL(".github/workflows/", root);
const workflows = readdirSync(folder).map((name) => ({
  name,
  text: readFileSync(new URL(name, folder), "utf8"),
}));

test("every action is GitHub's own, pinned to a commit with its version beside it", () => {
  const uses = workflows.flatMap(({ name, text }) =>
    [...text.matchAll(/^\s*(?:- )?uses:\s*(.*)$/gm)].map(([, action]) => `${name}: ${action}`),
  );
  assert.ok(uses.length > 0);
  for (const use of uses) {
    assert.match(use, /: actions\/[\w-]+@[0-9a-f]{40} # v\d+\.\d+\.\d+$/);
  }
});

test("nothing is restored from a cache that only nearly matches", () => {
  for (const { name, text } of workflows) assert.doesNotMatch(text, /restore-keys/, name);
});

test("each project says which packages may run a script when they are installed", () => {
  for (const project of ["app", "server", "place-data", "release"]) {
    const read = (file) => readFileSync(new URL(`${project}/${file}`, root), "utf8");
    assert.ok(JSON.parse(read("package.json")).allowScripts, project);
    assert.match(read(".npmrc"), /^strict-allow-scripts=true$/m, project);
  }
});
