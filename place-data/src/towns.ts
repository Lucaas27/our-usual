import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// Makes the list of UK towns that comes with the app, from two files that GeoNames gives away. Run
// by hand, about once a year. See "Towns" in docs/place-data.md.

const smallest = 1000;
/** Parts of a farm or estate, not towns. */
const notTowns = new Set(["PPLL", "PPLF", "PPLH", "PPLQ", "PPLW"]);

/** The name, the county if it says more than the name, latitude, longitude and people. */
export type Town = [
  name: string,
  county: string,
  latitude: number,
  longitude: number,
  people: number,
];

/** "City and Borough of Salford" is only "Salford" to anyone who lives there. */
export const plainCounty = (name: string) =>
  name
    .replace(/^(the )?((royal|metropolitan|city|borough|county|district|and|&) )+of /i, "")
    .replace(/ (city|county borough)$/i, "");

export function townsFrom(cities: string, counties: string): Town[] {
  const countyNames = new Map(
    counties.split("\n").map((line) => {
      const [code = "", name = ""] = line.split("\t");
      return [code, plainCounty(name)];
    }),
  );
  const towns = cities.split("\n").flatMap((line): Town[] => {
    const row = line.split("\t");
    const [, name = "", , , latitude, longitude, , kind = "", country, , nation, county] = row;
    const people = Number(row[14]);
    if (country !== "GB" || notTowns.has(kind) || people < smallest) return [];
    const inCounty = countyNames.get(`GB.${nation}.${county}`) ?? "";
    return [
      [
        name,
        inCounty === name ? "" : inCounty,
        // To about 100 metres, which is plenty for a town.
        Number(Number(latitude).toFixed(3)),
        Number(Number(longitude).toFixed(3)),
        people,
      ],
    ];
  });
  const seen = new Set<string>();
  return towns
    .sort((a, b) => b[4] - a[4] || a[0].localeCompare(b[0], "en-GB"))
    .filter(([name, county]) => {
      const key = `${name}, ${county}`;
      return !seen.has(key) && seen.add(key);
    });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const folder = process.argv[2];
  if (!folder) throw new Error("Say which folder has cities500.txt and admin2Codes.txt");
  const read = (name: string) => readFileSync(join(folder, name), "utf8");
  const towns = townsFrom(read("cities500.txt"), read("admin2Codes.txt"));
  if (towns.length < 3500 || towns[0]?.[0] !== "London") throw new Error("That can't be right");
  const lines = towns.map((town) => JSON.stringify(town)).join(",\n");
  writeFileSync(new URL("../../app/src/towns.json", import.meta.url), `[\n${lines}\n]\n`);
  console.log(`${towns.length} towns`);
}
