import assert from "node:assert/strict";
import { it } from "node:test";
import { townsFrom } from "../src/towns.ts";

const row = (name: string, county: string, people: number, kind = "PPL", country = "GB") =>
  [
    "1",
    name,
    name,
    "",
    "53.48095",
    "-2.23743",
    "P",
    kind,
    country,
    "",
    "ENG",
    county,
    "",
    "",
    people,
  ].join("\t");

it("keeps UK towns, the biggest first, with a county only where it says more", () => {
  const cities = [
    row("Newport", "ISLE", 24_000),
    row("Salford", "SAL", 129_000),
    row("Newport", "ISLE", 2000),
    row("Hamlet", "SAL", 900),
    row("Farm", "SAL", 5000, "PPLL"),
    row("Paris", "X", 2_000_000, "PPLC", "FR"),
  ].join("\n");
  const counties = "GB.ENG.ISLE\tIsle of Wight\nGB.ENG.SAL\tCity and Borough of Salford\n";
  assert.deepEqual(townsFrom(cities, counties), [
    ["Salford", "", 53.481, -2.237, 129_000],
    ["Newport", "Isle of Wight", 53.481, -2.237, 24_000],
  ]);
});
