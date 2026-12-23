import assert from "node:assert/strict";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";
import { squareAt } from "../../app/src/squares.ts";
import { build, type Version } from "../src/build.ts";
import { toRow } from "../src/place.ts";
import { problems } from "../src/problems.ts";
import { towns } from "../src/uk.ts";
import { place } from "./fixtures.ts";

const categories = [
  "restaurant",
  "cafe",
  "bar",
  "bakery",
  "alcoholic_beverage_venue",
  "food_court",
];

/** Big enough to look like the real thing: every town, every kind. */
const wholeUk = Array.from({ length: 300_000 }, (_, index) => {
  const all = Object.values(towns);
  return place({
    ...all[index % all.length]!,
    categories: ["food_and_drink", categories[index % categories.length]!],
  });
});
const good = build(wholeUk, "2026-12-16.0");

test("puts each place in the file for its own square", () => {
  const { files, about } = build([place({ id: "one" }), place({ id: "far", latitude: 55 })], "r");
  assert.equal(about.squares, 2);
  const file = files.get(squareAt(towns.Manchester))!;
  const { places } = JSON.parse(gunzipSync(file).toString());
  assert.deepEqual(
    places.map(([id]: [string]) => id),
    ["one"],
  );
});

test("lets a sound build through", () => {
  assert.deepEqual(problems(good), []);
  assert.deepEqual(problems(good, good.about), []);
});

test("stops a build that is far too small, or missing part of the country", () => {
  const found = problems(build([place()], "r")).join("\n");
  assert.match(found, /Only 1 places/);
  assert.match(found, /in and around Belfast/);
});

test("stops a place outside the UK or listed twice", () => {
  const twice = toRow(place());
  const paris = toRow(place({ longitude: 2.35, latitude: 48.85 }));
  const bad = { ...good, rows: new Map(good.rows).set("bad", [twice, twice, paris]) };
  const found = problems(bad).join("\n");
  assert.match(found, /1 places are outside the UK/);
  assert.match(found, /appear twice/);
});

test("stops a sudden drop unless it is accepted", () => {
  const before: Version = { ...good.about, places: 400_000 };
  assert.match(problems(good, before).join("\n"), /fell from 400000 to 300000/);
  assert.deepEqual(problems(good, before, true), []);
});

test("notices one kind emptying while the total holds", () => {
  const before: Version = { ...good.about, kinds: { ...good.about.kinds, Bakery: 200_000 } };
  assert.match(problems(good, before).join("\n"), /"Bakery" fell/);
});
