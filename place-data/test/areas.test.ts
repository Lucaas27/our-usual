import assert from "node:assert/strict";
import { it } from "node:test";
import { findInPack } from "../../app/src/postcode-pack.ts";
import { districtsFrom, fromGrid, pack, sectorsFrom, smallAreasFrom } from "../src/areas.ts";

const row = (code: string, latitude: number, longitude: number) =>
  ["GB", code, "Town", "", "", "", "", "", "", latitude, longitude, 6].join("\t");
const rows = [
  row("M4 5JA", 53.485, -2.235),
  row("M4 5AB", 53.481, -2.239),
  row("M45 5JA", 53.55, -2.29),
  row("M4 6ZZ", 53.49, -2.22),
  row("BT1 5GS", 54.6, -5.93),
  row("JE2 3AB", 49.18, -2.1),
].join("\n");

it("finds a packed postcode, and nothing for one that doesn't exist", () => {
  const packed = pack(sectorsFrom(rows));
  const near = (district: string, rest: string, latitude: number, longitude: number) => {
    const found = findInPack(packed, district, rest);
    assert.ok(found, `${district} ${rest}`);
    assert.ok(Math.abs(found.latitude - latitude) < 0.0001);
    assert.ok(Math.abs(found.longitude - longitude) < 0.0001);
  };
  near("M4", "5JA", 53.485, -2.235);
  near("M4", "5AB", 53.481, -2.239);
  near("M45", "5JA", 53.55, -2.29);
  near("M4", "6ZZ", 53.49, -2.22);
  for (const [district, rest] of [
    ["M4", "5JB"],
    ["M4", "7JA"],
    ["M4", "5CI"],
    ["ZZ9", "9ZZ"],
    ["BT1", "5GS"],
    ["JE2", "3AB"],
  ] as const) {
    assert.equal(findInPack(packed, district, rest), undefined);
  }
});

it("has the middle of each first half, with Northern Ireland's from the short list", () => {
  const halves = [row("BT1", 54.583, -5.933), row("M4", 1, 1)].join("\n");
  assert.deepEqual(districtsFrom(sectorsFrom(rows), halves), [
    ["BT1", 54.583, -5.933],
    ["M4", 53.485, -2.231],
    ["M45", 53.55, -2.29],
  ]);
});

it("turns the national grid into latitude and longitude", () => {
  // Trig point from Ordnance Survey's own worked example, moved to the phones' map.
  const { latitude, longitude } = fromGrid(651409.903, 313177.27);
  assert.ok(Math.abs(latitude - 52.65798) < 0.0001, String(latitude));
  assert.ok(Math.abs(longitude - 1.71605) < 0.0001, String(longitude));
});

it("adds the areas that aren't towns already, in both of Wales's languages", () => {
  const line = (name: string, kind: string, x: number, other = "", within = "") =>
    `id,uri,${name},,${other},,populatedPlace,${kind},${x},398000,,,,,,,,,${within},,,,,,,,,,,,,,,`;
  const areas = smallAreasFrom(
    [
      line("Ancoats", "Suburban Area", 385_000, "", "Manchester"),
      line("Manchester", "City", 384_000),
      line('"Lower, Upper"', "Village", 300_000, "", "City of Salford"),
      line("Tiny", "Hamlet", 300_000),
      line("Llan", "Village", 310_000, "Church"),
      "id,uri,Ancoats Road,,,,transportNetwork,Named Road,1,1",
    ],
    [["Manchester", "", 53.481, -2.237, 500_000]],
  );
  assert.deepEqual(
    areas.map(([name, within]) => [name, within]),
    [
      ["Ancoats", "Manchester"],
      ["Church", ""],
      ["Llan", ""],
      ["Lower, Upper", "Salford"],
    ],
  );
  assert.deepEqual(areas[0]!.slice(2), [53.479, -2.227]);
});
