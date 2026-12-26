import { Asset } from "expo-asset";
import { File } from "expo-file-system";
import { findInPack } from "./postcode-pack";
import type { Position } from "./squares";
import { matchTowns, nearestTown } from "./towns";
import { finder, metresBetween, searchable } from "./uk-places";

// The UK's towns, smaller areas and postcodes, for finding a part of the map. They come with the
// app, so it works without signal and what people type stays on the phone. `place-data/src/areas.ts`
// makes the files.

/** Somewhere the map can go. */
export type Area = {
  name: string;
  detail: string;
  position: Position;
  zoom: number;
  /** A full postcode, which is small enough for a pin. */
  isExact?: boolean;
};

type SmallArea = [name: string, within: string, latitude: number, longitude: number];
type Listed = { area: SmallArea; words: ReturnType<typeof searchable> };
const smallAreas: Listed[] = [];
let listing: Promise<void> | undefined;
/** In small steps, because doing all of them at once would swallow what someone is typing. */
export function loadSmallAreas() {
  listing ??= (async () => {
    const areas = require("./small-areas.json") as SmallArea[];
    const step = 1000;
    for (let from = 0; from < areas.length; from += step) {
      await new Promise((next) => setTimeout(next, 0));
      for (const area of areas.slice(from, from + step)) {
        smallAreas.push({ area, words: searchable(area[0], area[1]) });
      }
    }
  })();
  return listing;
}

let pack: Promise<Uint8Array> | undefined;
export function loadPostcodes() {
  pack ??= (async () => {
    const asset = Asset.fromModule(require("../assets/postcodes.bin") as number);
    await asset.downloadAsync();
    return new File(asset.localUri ?? asset.uri).bytes();
  })();
  // Tried again next time if it failed.
  pack.catch(() => (pack = undefined));
  return pack;
}

const near = (position: Position) => `near ${nearestTown(position).name}`;

/** Capitals don't matter, nor does a space unless it's needed to tell "M4 5" from "M45". */
function asPostcode(text: string) {
  const typed = text.trim().toUpperCase().replace(/\s+/g, " ");
  const whole = /^([A-Z]{1,2}\d[A-Z\d]?) ?(\d[A-Z]{2})$/.exec(typed);
  if (whole) return { district: whole[1]!, rest: whole[2] };
  const part = /^([A-Z]{1,2}\d[A-Z\d]?)( ?\d[A-Z]?| )?$/.exec(typed);
  return part ? { district: part[1]!, rest: undefined } : undefined;
}

/** Where a full postcode is. */
export async function findPostcode(text: string) {
  const { district, rest } = asPostcode(text) ?? {};
  return district && rest ? findInPack(await loadPostcodes(), district, rest) : undefined;
}

/** Without `postcodes`, which take a moment to read, it knows only the first halves. */
function findPostcodes(text: string, postcodes: Uint8Array | undefined): Area[] {
  const typed = asPostcode(text);
  if (!typed) return [];
  const { district, rest } = typed;
  const areas: Area[] = [];
  const exact = rest && postcodes ? findInPack(postcodes, district, rest) : undefined;
  if (exact) {
    areas.push({
      name: `${district} ${rest}`,
      detail: `Postcode, ${near(exact)}`,
      position: exact,
      zoom: 15,
      isExact: true,
    });
  }
  const districts = require("./postcode-districts.json") as [string, number, number][];
  const wider = districts.filter(([code]) => code === district);
  // "SW1" is only the start of "SW1A" and others.
  const starts = wider.length > 0 ? wider : districts.filter(([code]) => code.startsWith(district));
  for (const [name, latitude, longitude] of starts.slice(0, 4)) {
    const position = { latitude, longitude };
    const detail = `${exact ? "The wider area" : "Postcode area"}, ${near(position)}`;
    areas.push({ name, detail, position, zoom: 14 });
  }
  return areas;
}

/**
 * The best first, from what has been loaded so far. Towns come before smaller areas, and those near you before the same name far
 * away.
 */
export function findAreas(
  text: string,
  around: Position,
  postcodes?: Uint8Array,
  limit = 5,
): Area[] {
  if (text.trim() === "") return [];
  const match = finder(text);
  const towns = matchTowns(text).map(({ town, score }) => ({
    score,
    metres: 0,
    area: {
      name: town.name,
      detail: town.county || "Town or city",
      position: { latitude: town.latitude, longitude: town.longitude },
      zoom: 13.5,
    },
  }));
  const smaller = smallAreas
    .map(({ area, words }) => ({ area, score: match(words) }))
    .filter(({ score }) => score > 0)
    .map(({ area: [name, within, latitude, longitude], score }) => {
      const position = { latitude, longitude };
      const area: Area = { name, detail: within || "Area", position, zoom: 14 };
      return { score, metres: metresBetween(around, position), area };
    });
  return [
    ...findPostcodes(text, postcodes),
    ...[...towns, ...smaller]
      .sort((a, b) => b.score - a.score || a.metres - b.metres)
      .map(({ area }) => area),
  ].slice(0, limit);
}
