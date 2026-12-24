import { readSetting, saveSetting } from "./settings";
import { finder, searchable } from "./uk-places";

// The UK's towns, for browsing public lists. `place-data/src/towns.ts` makes the file.

export type Town = {
  name: string;
  /** Empty when it says no more than the name. */
  county: string;
  latitude: number;
  longitude: number;
  /** How far its places reach from the middle. */
  km: number;
};

const reach = (people: number) =>
  people > 5_000_000 ? 20 : people > 250_000 ? 8 : people > 50_000 ? 5 : 3;

type Listed = { town: Town; words: ReturnType<typeof searchable> };
let all: Listed[] | undefined;
/** The biggest first. Read only once someone looks for a town. */
function towns() {
  all ??= (require("./towns.json") as [string, string, number, number, number][]).map(
    ([name, county, latitude, longitude, people]) => ({
      town: { name, county, latitude, longitude, km: reach(people) },
      words: searchable(name, county),
    }),
  );
  return all;
}

/** Those whose names start with the words come before those that only contain them. */
export function findTowns(text: string, limit = 12) {
  const townsOf = (listed: Listed[]) => listed.slice(0, limit).map(({ town }) => town);
  if (text.trim() === "") return townsOf(towns());
  const match = finder(text);
  const starts: Listed[] = [];
  const others: Listed[] = [];
  for (const one of towns()) {
    const score = match(one.words);
    if (score >= 0.9) starts.push(one);
    else if (score > 0) others.push(one);
  }
  return townsOf([...starts, ...others]);
}

const nameInFull = ({ name, county }: Town) => `${name}, ${county}`;

/** The town chosen last, on this phone only. */
export function lastTown() {
  const saved = readSetting("town");
  return saved === undefined
    ? undefined
    : towns().find(({ town }) => nameInFull(town) === saved)?.town;
}
export const keepTown = (town: Town) => saveSetting("town", nameInFull(town));
