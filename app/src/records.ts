import { type DishRating, type Rating, ratingOf, ratings } from "./dish-ratings";
import { db, fromLists, mostLists, toLists } from "./db";
import { plainName } from "./names";
import { maxPhotos } from "./photos";
import { type Kind, kinds, readDishRatings } from "./places";
import { isWebLink } from "./web-link";

// How places and visits are written outside this phone's database, in accounts. Those live for years, so never change what these fields mean. Only add to them.
export type SavedPlace = {
  id: string;
  name: string;
  kind: Kind;
  overtureId?: string;
  address?: string;
  position?: { longitude: number; latitude: number };
  createdAt: string;
};
export type SavedVisit = {
  id: string;
  placeId: string;
  visitedOn: string;
  score: number;
  /** No longer asked or shown. What was said before is only kept, and passed on as it was. */
  wouldGoBack?: boolean;
  pricePence?: number;
  note?: string;
  /** Whether people in its lists may read the note. Missing means no. */
  noteShared?: boolean;
  dishes: string[];
  /**
   * How the dishes were, for their owner only. One for a dish that isn't on the visit any more means
   * nothing: an older app took the dish off. Missing from what an older app saved. This one always
   * says so, even when there are none, because the server keeps what isn't mentioned.
   */
  dishRatings?: DishRating[];
  people: string[];
  photos: string[];
  /** The IDs of the lists it is in. Missing from what was saved before there were any: in none. */
  lists?: string[];
  createdAt: string;
};
export type SavedWant = {
  placeId: string;
  note?: string;
  /** The web page where they saw it. Only its owner ever gets it. */
  link?: string;
  lists?: string[];
  createdAt: string;
};

/** How a visit or a place to try is written in an account, with its place inside. */
export type VisitBody = Omit<SavedVisit, "id" | "placeId"> & { place: SavedPlace };
export type WantBody = Omit<SavedWant, "placeId"> & { place: SavedPlace };

// Every field this version knows. The types make sure that a new one is added here too.
const knownInPlace: Record<keyof SavedPlace, true> = {
  id: true,
  name: true,
  kind: true,
  overtureId: true,
  address: true,
  position: true,
  createdAt: true,
};
const knownInBoth = { place: true, note: true, lists: true, createdAt: true } as const;
const knownInWant: Record<keyof WantBody, true> = { ...knownInBoth, link: true };
const knownInVisit: Record<keyof VisitBody, true> = {
  ...knownInBoth,
  visitedOn: true,
  score: true,
  wouldGoBack: true,
  pricePence: true,
  noteShared: true,
  dishes: true,
  dishRatings: true,
  people: true,
  photos: true,
};

const without = (body: object, known: object) =>
  Object.fromEntries(Object.entries(body).filter(([field]) => !(field in known)));

/**
 * What a newer version of the app said that this one doesn't know, as its row holds it. A change
 * here sends everything again, and without this it would erase that for every phone. The server's
 * limit for the whole body also limits this.
 */
export const unknownIn = (kind: "visit" | "want", body: { place: object }) =>
  JSON.stringify({
    ...without(body, kind === "visit" ? knownInVisit : knownInWant),
    place: without(body.place, knownInPlace),
  });

/** Puts that back. What this version knows wins, wherever it says something. */
export function withUnknown<Body extends VisitBody | WantBody>(body: Body, column: string): Body {
  const unknown = JSON.parse(column) as { place?: object };
  return {
    ...unknown,
    ...said(body),
    place: { ...unknown.place, ...said(body.place) },
  };
}
const said = <T extends object>(fields: T) =>
  Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined)) as T;

/** Everything on this phone, as it is written in an account. */
export function readRecords() {
  const inOrder = (table: string, column: string) => {
    const found = new Map<string, string[]>();
    for (const row of db.getAllSync<{ visit_id: string; value: string }>(
      `SELECT visit_id, ${column} AS value FROM ${table} ORDER BY position`,
    )) {
      found.set(row.visit_id, [...(found.get(row.visit_id) ?? []), row.value]);
    }
    return (id: string) => found.get(id) ?? [];
  };
  const dishes = inOrder("dishes", "name");
  const dishRatings = readDishRatings();
  const people = inOrder("companions", "name");
  const photos = inOrder("photos", "file");
  return {
    places: db
      .getAllSync<{
        id: string;
        name: string;
        kind: Kind;
        overture_id: string | null;
        address: string | null;
        longitude: number | null;
        latitude: number | null;
        created_at: string;
      }>("SELECT * FROM places ORDER BY rowid")
      .map((row): SavedPlace => ({
        id: row.id,
        name: row.name,
        kind: row.kind,
        overtureId: row.overture_id ?? undefined,
        address: row.address ?? undefined,
        position:
          row.longitude === null || row.latitude === null
            ? undefined
            : { longitude: row.longitude, latitude: row.latitude },
        createdAt: row.created_at,
      })),
    visits: db
      .getAllSync<{
        id: string;
        place_id: string;
        visited_on: string;
        score: number;
        would_go_back: number | null;
        price_pence: number | null;
        note: string | null;
        note_shared: number;
        lists: string;
        created_at: string;
      }>("SELECT * FROM visits ORDER BY rowid")
      .map((row): SavedVisit => ({
        id: row.id,
        placeId: row.place_id,
        visitedOn: row.visited_on,
        score: row.score,
        wouldGoBack: row.would_go_back === null ? undefined : row.would_go_back === 1,
        pricePence: row.price_pence ?? undefined,
        note: row.note ?? undefined,
        noteShared: row.note_shared === 1 || undefined,
        dishes: dishes(row.id),
        dishRatings: dishRatings(row.id),
        people: people(row.id),
        photos: photos(row.id),
        lists: toLists(row.lists),
        createdAt: row.created_at,
      })),
    wants: db
      .getAllSync<{
        place_id: string;
        note: string | null;
        link: string | null;
        lists: string;
        created_at: string;
      }>("SELECT * FROM wants ORDER BY rowid")
      .map((row): SavedWant => ({
        placeId: row.place_id,
        note: row.note ?? undefined,
        link: row.link ?? undefined,
        lists: toLists(row.lists),
        createdAt: row.created_at,
      })),
  };
}

/**
 * Finds places on this phone that match saved ones. The same place may have another ID here, if it
 * was typed in again. It reads every place once, so get another after any of them has gone.
 */
export function placeFinder() {
  // Matched as `samePlace` does, without going through thousands of places for each visit.
  const ids = new Set<string>();
  const byOvertureId = new Map<string, string>();
  const byName = new Map<string, string>();
  const know = (id: string, name: string, overtureId?: string | null) => {
    ids.add(id);
    const [known, key] = overtureId ? [byOvertureId, overtureId] : [byName, plainName(name)];
    if (!known.has(key)) known.set(key, id);
  };
  for (const { id, name, overture_id } of db.getAllSync<{
    id: string;
    name: string;
    overture_id: string | null;
  }>("SELECT id, name, overture_id FROM places")) {
    know(id, name, overture_id);
  }
  const find = ({ id, name, overtureId }: SavedPlace) => {
    if (ids.has(id)) return id;
    return overtureId ? byOvertureId.get(overtureId) : byName.get(plainName(name));
  };
  /** `changedAt` is when whatever names this place was last changed. */
  const findOrAdd = (place: SavedPlace, changedAt: number) => {
    const { longitude = null, latitude = null } = place.position ?? {};
    const id = find(place);
    if (id) {
      // Somewhere saved with only a name gets its pin.
      db.runSync(
        "UPDATE places SET longitude = ?, latitude = ? WHERE id = ? AND longitude IS NULL",
        [longitude, latitude, id],
      );
      // Its kind can be changed later. The last thing changed there knows best, in any order.
      db.runSync(
        `UPDATE places SET kind = ?1 WHERE id = ?2 AND ?3 >= (SELECT coalesce(max(changed_at), 0)
           FROM (SELECT changed_at FROM visits WHERE place_id = ?2
             UNION ALL SELECT changed_at FROM wants WHERE place_id = ?2))`,
        [place.kind, id, changedAt],
      );
      return id;
    }
    db.runSync(
      `INSERT INTO places (id, name, kind, overture_id, address, longitude, latitude, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        place.id,
        place.name,
        place.kind,
        place.overtureId ?? null,
        place.address ?? null,
        longitude,
        latitude,
        place.createdAt,
      ],
    );
    know(place.id, place.name, place.overtureId);
    return place.id;
  };
  return { find, findOrAdd };
}

/** Writes a visit and everything in it. */
export function insertRecord(
  visit: Omit<SavedVisit, "placeId">,
  placeId: string,
  changedAt: number,
  unknown: string,
) {
  db.runSync(
    `INSERT INTO visits
       (id, place_id, visited_on, score, would_go_back, price_pence, note, note_shared, lists,
        created_at, changed_at, unknown)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      visit.id,
      placeId,
      visit.visitedOn,
      visit.score,
      visit.wouldGoBack === undefined ? null : Number(visit.wouldGoBack),
      visit.pricePence ?? null,
      visit.note ?? null,
      Number(visit.noteShared ?? false),
      fromLists(visit.lists),
      visit.createdAt,
      changedAt,
      unknown,
    ],
  );
  visit.dishes.forEach((name, position) =>
    db.runSync("INSERT INTO dishes (visit_id, position, name, rating) VALUES (?, ?, ?, ?)", [
      visit.id,
      position,
      name,
      ratingOf(visit.dishRatings ?? [], name) ?? null,
    ]),
  );
  const extras = { companions: visit.people, photos: visit.photos };
  for (const [table, values] of Object.entries(extras)) {
    const column = table === "photos" ? "file" : "name";
    values.forEach((value, position) =>
      db.runSync(`INSERT INTO ${table} (visit_id, position, ${column}) VALUES (?, ?, ?)`, [
        visit.id,
        position,
        value,
      ]),
    );
  }
}

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
export const isListOf = <T>(value: unknown, isOne: (item: unknown) => item is T): value is T[] =>
  Array.isArray(value) && value.every(isOne);
const isText = (value: unknown): value is string =>
  typeof value === "string" && value.trim() !== "" && value.length <= 2000;
const isDishRating = (value: unknown): value is DishRating =>
  isRecord(value) && isText(value.dish) && ratings.includes(value.rating as Rating);
export const isDishRatings = (value: unknown): value is DishRating[] =>
  isListOf(value, isDishRating);
const isMissingOr = <T>(value: unknown, isOne: (item: unknown) => item is T) =>
  value === undefined || isOne(value);
const isId = (value: unknown): value is string =>
  typeof value === "string" && /^[\w-]{1,100}$/.test(value);
// Goes into a file's address, so it can't be allowed to point anywhere else.
const isPhotoName = (value: unknown): value is string =>
  typeof value === "string" && /^[\w-]{1,100}\.jpe?g$/i.test(value);
const isDay = (value: unknown): value is string => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  // "2026-02-31" would quietly become 3 March.
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
};
// What the server takes, so that nothing it kept is refused here.
const isLists = (value: unknown): value is string[] =>
  isListOf(value, (id): id is string => typeof id === "string" && id.length <= 100) &&
  value.length <= mostLists;
const isBetween = (value: unknown, low: number, high: number) =>
  typeof value === "number" && value >= low && value <= high;

const isPosition = (value: unknown): value is SavedPlace["position"] =>
  isRecord(value) && isBetween(value.longitude, -180, 180) && isBetween(value.latitude, -90, 90);
export const isPlace = (value: unknown): value is SavedPlace =>
  isRecord(value) &&
  isId(value.id) &&
  isText(value.name) &&
  kinds.includes(value.kind as Kind) &&
  isMissingOr(value.overtureId, isText) &&
  isMissingOr(value.address, isText) &&
  isMissingOr(value.position, isPosition) &&
  isText(value.createdAt);
export const isVisit = (value: unknown): value is SavedVisit =>
  isRecord(value) &&
  isId(value.id) &&
  isId(value.placeId) &&
  isDay(value.visitedOn) &&
  isBetween(value.score, 1, 10) &&
  (value.wouldGoBack === undefined || typeof value.wouldGoBack === "boolean") &&
  (value.pricePence === undefined ||
    (Number.isInteger(value.pricePence) && isBetween(value.pricePence, 0, 1e9))) &&
  isMissingOr(value.note, isText) &&
  (value.noteShared === undefined || typeof value.noteShared === "boolean") &&
  isListOf(value.dishes, isText) &&
  isMissingOr(value.dishRatings, isDishRatings) &&
  isListOf(value.people, isText) &&
  isListOf(value.photos, isPhotoName) &&
  value.photos.length <= maxPhotos &&
  // Each is one file on this phone. The database refuses one that another visit has.
  new Set(value.photos).size === value.photos.length &&
  isMissingOr(value.lists, isLists) &&
  isText(value.createdAt);
export const isWant = (value: unknown): value is SavedWant =>
  isRecord(value) &&
  isId(value.placeId) &&
  isMissingOr(value.note, isText) &&
  isMissingOr(value.link, isWebLink) &&
  isMissingOr(value.lists, isLists) &&
  isText(value.createdAt);
