import { placesAddress } from "./server";
import { Paths } from "expo-file-system";
import { deleteDatabaseSync, openDatabaseSync, type SQLiteDatabase } from "expo-sqlite";
import { kinds, type Kind, type PlaceInfo } from "./places";
import { squaresAround, type PlaceRow, type Position, type SquareFile } from "./squares";
import { noticeTooOld, saysVersion } from "./version";

// The UK's food and drink places, copied to the phone a few map squares at a time and
// searched here, so it works on poor signal and nobody's searches reach the server.
//
// A screen calls `savePlacesAround` when it knows where to look, and `searchUkPlaces` as
// often as it likes, before, during and after.

/** A place ready to be saved, and how far it is from where you searched. */
export type UkPlace = PlaceInfo & { overtureId: string; position: Position; metresAway: number };

const server = `${placesAddress}/places`;
const day = 24 * 60 * 60 * 1000;
/** Enough for a dozen towns, at most a few dozen megabytes. */
const squaresKept = 100;

// Kept apart from the visits. Nothing here is precious: it can all be downloaded again, so a
// new layout starts from empty instead of needing migrations.
//
// The squares show roughly where someone has been, so they live in the cache folder, which
// never goes into a backup, and only their order of use is kept, not the time.
const layout = 1;
const copyName = "uk-places.db";
const db = openCopy();

/** One that can't be opened is thrown away for a new one, or it would stop the app at each start. */
function openCopy() {
  try {
    return openAndPrepare(copyName);
  } catch (error) {
    console.error(error);
  }
  try {
    deleteDatabaseSync(copyName, Paths.cache.uri);
    return openAndPrepare(copyName);
  } catch (error) {
    console.error(error);
    // Lasts until the app closes, which still finds places.
    return openAndPrepare(":memory:");
  }
}

function openAndPrepare(name: string) {
  const opened = openDatabaseSync(name, undefined, Paths.cache.uri);
  try {
    prepare(opened);
    return opened;
  } catch (error) {
    // An open one can't be deleted.
    opened.closeSync();
    throw error;
  }
}

function prepare(opened: SQLiteDatabase) {
  const [found] = opened.getAllSync<{ user_version: number }>("PRAGMA user_version");
  if (found?.user_version === layout) return;
  opened.execSync(`
    DROP TABLE IF EXISTS squares;
    DROP TABLE IF EXISTS current;
    CREATE TABLE squares (
      name TEXT PRIMARY KEY NOT NULL,
      version TEXT NOT NULL,
      places TEXT NOT NULL,
      last_used INTEGER NOT NULL
    );
    CREATE TABLE current (
      only_row INTEGER PRIMARY KEY CHECK (only_row = 1),
      version TEXT NOT NULL,
      checked_at INTEGER NOT NULL
    );
    PRAGMA user_version = ${layout};`);
}

class NoSignal extends Error {}

const onTheirWay = new Map<string, Promise<unknown>>();

/** The map moves on before a download ends, and most of the squares it then needs are the same. */
function download(path: string) {
  const already = onTheirWay.get(path);
  if (already) return already;
  const asked = ask(path).finally(() => onTheirWay.delete(path));
  onTheirWay.set(path, asked);
  return asked;
}

/** Throws unless the answer is JSON from our server. A café's Wi-Fi sign-in page isn't. */
async function ask(path: string): Promise<unknown> {
  const response = await fetch(`${server}/${path}`, {
    signal: AbortSignal.timeout(20_000),
    headers: saysVersion(),
  }).catch(() => {
    throw new NoSignal();
  });
  noticeTooOld(response);
  if (!response.ok) throw new Error(`The server answered ${response.status}`);
  return response.json();
}

/** Asks at most once a day. Without signal, the version we last heard of will do. */
async function currentVersion(): Promise<{ version?: string; noSignal?: boolean }> {
  const [known] = db.getAllSync<{ version: string; checked_at: number }>("SELECT * FROM current");
  if (known && Math.abs(Date.now() - known.checked_at) < day) return known;
  try {
    const { version } = (await download("current")) as { version?: unknown };
    if (typeof version !== "string") return { version: known?.version };
    db.runSync("INSERT OR REPLACE INTO current (only_row, version, checked_at) VALUES (1, ?, ?)", [
      version,
      Date.now(),
    ]);
    return { version };
  } catch (error) {
    return { version: known?.version, noSignal: error instanceof NoSignal };
  }
}

/** Higher than any square's so far. */
const newest = "(SELECT coalesce(max(last_used), 0) + 1 FROM squares)";

/** Says whether it failed for want of a signal. */
async function saveSquare(name: string, version: string) {
  try {
    const file = (await download(`${version}/${name}`)) as Partial<SquareFile>;
    if (!Array.isArray(file.places)) return false;
    db.runSync(
      `INSERT OR REPLACE INTO squares (name, version, places, last_used) VALUES (?, ?, ?, ${newest})`,
      [name, version, JSON.stringify(file.places)],
    );
    opened.delete(name);
    return false;
  } catch (error) {
    // The copy from before, if there is one, stays.
    return error instanceof NoSignal;
  }
}

/**
 * Downloads the squares around a position that the phone doesn't have, or has an old copy of.
 * Never throws. `missing` is how many it still has no copy of at all: 0 means a search covers
 * everything nearby, and 9 means there is nothing to search yet. `noSignal` is whether that was
 * because our server couldn't be reached at all.
 */
export async function savePlacesAround(
  position: Position,
): Promise<{ missing: number; noSignal: boolean }> {
  const names = squaresAround(position);
  const { version, noSignal = false } = await currentVersion();
  const failures = [noSignal];
  if (version) {
    const saved = versionsOf(names);
    const wanted = names.filter((name) => saved.get(name) !== version);
    failures.push(...(await Promise.all(wanted.map((name) => saveSquare(name, version)))));
  }
  db.runSync(`UPDATE squares SET last_used = ${newest} WHERE name IN (${marks(names)})`, names);
  db.runSync(
    `DELETE FROM squares WHERE name NOT IN
     (SELECT name FROM squares ORDER BY last_used DESC, rowid DESC LIMIT ${squaresKept})`,
  );
  const missing = names.length - versionsOf(names).size;
  return { missing, noSignal: missing > 0 && failures.includes(true) };
}

const marks = (values: unknown[]) => values.map(() => "?").join(", ");

const versionsOf = (names: string[]) =>
  new Map(
    db
      .getAllSync<{ name: string; version: string }>(
        `SELECT name, version FROM squares WHERE name IN (${marks(names)})`,
        names,
      )
      .map(({ name, version }) => [name, version]),
  );

type Searchable = { name: string; words: string[]; addressWords: string[] };
type Opened = Searchable & { row: PlaceRow };

/** The squares of the last search, ready to search again on the next key press. */
let opened = new Map<string, Opened[]>();

function openSquares(names: string[]) {
  const missing = names.filter((name) => !opened.has(name));
  const rows =
    missing.length === 0
      ? []
      : db.getAllSync<{ name: string; places: string }>(
          `SELECT name, places FROM squares WHERE name IN (${marks(missing)})`,
          missing,
        );
  const read = new Map(rows.map(({ name, places }) => [name, places]));
  const next = new Map<string, Opened[]>();
  for (const name of names) {
    const saved = read.get(name);
    const places = opened.get(name) ?? (saved && (JSON.parse(saved) as PlaceRow[]).map(open));
    if (places) next.set(name, places);
  }
  opened = next;
  return [...next.values()].flat();
}

const open = (row: PlaceRow): Opened => ({ row, ...searchable(row[1], row[3]) });

/** Made once for each name in a long list, because tidying the words is the slow part. */
export function searchable(text: string, address: string): Searchable {
  const name = plain(text);
  return { name, words: name.split(" "), addressWords: plain(address).split(" ") };
}

/** "The Café & Bar" and "cafe and bar" are the same to someone typing. */
const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/^the (?=.)/, "");

/** From 0, not a match, to 1, the exact name. */
function nameMatch({ name, words, addressWords }: Searchable, wanted: string) {
  if (name === wanted) return 1;
  if (name.startsWith(wanted)) return 0.9;
  const typed = wanted.split(" ");
  const inName = typed.filter((start) => words.some((word) => word.startsWith(start)));
  if (inName.length === typed.length) return 0.75;
  // "costa deansgate"
  const inAddress = (start: string) => addressWords.some((word) => word.startsWith(start));
  if (inName.length > 0 && typed.every((start) => inName.includes(start) || inAddress(start))) {
    return 0.7;
  }
  // "mcdonalds" for "Mc Donald's"
  return name.replaceAll(" ", "").includes(wanted.replaceAll(" ", "")) ? 0.5 : 0;
}

/** Whether typing this finds a place on your own lists, judged as the search judges real ones. */
export const finds = (text: string, { name, address = "" }: { name: string; address?: string }) =>
  finder(text)(searchable(name, address)) > 0;

/** How well each name matches what was typed, from 0 to 1. */
export function finder(text: string) {
  const wanted = plain(text);
  return (one: Searchable) => nameMatch(one, wanted);
}

/** Close enough over a few kilometres, and much quicker than the exact sum. */
export function metresBetween(a: Position, b: Position) {
  const metresPerDegree = 111_195;
  const squeeze = Math.cos((a.latitude * Math.PI) / 180);
  return Math.hypot(
    (a.latitude - b.latitude) * metresPerDegree,
    (a.longitude - b.longitude) * metresPerDegree * squeeze,
  );
}

/**
 * Searches the copies on the phone around a position, best first. Without any text, it
 * suggests what's nearby. The name counts most, then the distance, then how sure Overture
 * is that the place exists, which keeps its junk down the list.
 */
export function searchUkPlaces(text: string, near: Position, limit = 20): UkPlace[] {
  const wanted = plain(text);
  const matches: { place: UkPlace; rank: number }[] = [];
  for (const candidate of openSquares(squaresAround(near))) {
    const match = wanted ? nameMatch(candidate, wanted) : 0;
    if (wanted && match === 0) continue;
    const place = placeOf(candidate.row, near);
    const confidence = candidate.row[6];
    matches.push({
      place,
      rank: match * 2 + 1 / (1 + place.metresAway / 1000) + confidence * 0.4,
    });
  }
  return matches
    .sort((a, b) => b.rank - a.rank)
    .slice(0, limit)
    .map(({ place }) => place);
}

/**
 * The one place on the phone that a maps app must mean, by its name and where it put the pin. Maps
 * differ by a few metres, and one may say "Dishoom" where another says "Dishoom Covent Garden".
 * Undefined when none fits or more than one does: then a person has to choose.
 *
 * With an `address`, the pin is only the middle of its postcode. Then it looks further, and the
 * number in the street says which one it is.
 */
export function sharedNamed(name: string, pin: Position, address?: string) {
  const wanted = plain(name);
  if (!wanted) return undefined;
  const near = openSquares(squaresAround(pin))
    .map((one) => ({ name: one.name, place: placeOf(one.row, pin) }))
    .filter(({ place }) => place.metresAway <= (address ? 500 : 200));
  const numbers = numbersIn(address);
  const isThere = ({ place }: (typeof near)[number]) => {
    const its = numbersIn(place.address);
    return its.length > 0 && its.every((number) => numbers.includes(number));
  };
  const named = near.filter((one) => one.name === wanted);
  const same = named.length > 1 && named.some(isThere) ? named.filter(isThere) : named;
  const alike = near.filter(
    (one) =>
      (address ? isThere(one) : one.place.metresAway <= 75) &&
      one.name !== "" &&
      (`${wanted} `.startsWith(`${one.name} `) || `${one.name} `.startsWith(`${wanted} `)),
  );
  const [found, another] = same.length > 0 ? same : alike;
  if (!found || another) return undefined;
  const { metresAway: _, ...place } = found.place;
  return place;
}

const numbersIn = (address = ""): string[] => address.match(/\d+/g) ?? [];

/** West, south, east and north. */
export type Bounds = [west: number, south: number, east: number, north: number];

/** Less sure ones are too often closed, or not places at all, to put on a map unasked. */
const sureEnough = 0.5;

/**
 * The places on the phone inside these bounds, the surest first. It looks no further than the
 * squares around the middle, which is more than a screen when names are readable.
 *
 * Leaves out other kinds before counting to the limit, or a city's bakeries would lose their room to
 * its restaurants.
 */
export function ukPlacesWithin(
  [west, south, east, north]: Bounds,
  kind?: Kind,
  limit = 300,
): UkPlace[] {
  const middle = { longitude: (west + east) / 2, latitude: (south + north) / 2 };
  return openSquares(squaresAround(middle))
    .filter(({ row: [, , itsKind, , longitude, latitude, confidence] }) => {
      const isInside =
        longitude >= west && longitude <= east && latitude >= south && latitude <= north;
      const isWanted = kind === undefined || toKind(itsKind) === kind;
      return isInside && isWanted && confidence >= sureEnough;
    })
    .sort((a, b) => b.row[6] - a.row[6])
    .slice(0, limit)
    .map(({ row }) => placeOf(row, middle));
}

/** A place from the area last searched or shown on a map. */
export function recentUkPlace(id: string): UkPlace | undefined {
  const place = [...opened.values()].flat().find(({ row }) => row[0] === id);
  return place && placeOf(place.row, { longitude: place.row[4], latitude: place.row[5] });
}

function placeOf(row: PlaceRow, near: Position): UkPlace {
  const [overtureId, name, kind, address, longitude, latitude] = row;
  const position = { longitude, latitude };
  return {
    overtureId,
    name,
    kind: toKind(kind),
    address: address || undefined,
    position,
    metresAway: metresBetween(near, position),
  };
}

/** A kind added after this version of the app shouldn't break it. */
const toKind = (kind: string): Kind => kinds.find((known) => known === kind) ?? "Restaurant";
