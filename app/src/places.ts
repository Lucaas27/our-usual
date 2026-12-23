import { useSyncExternalStore } from "react";
import { db } from "./db";
import { keepPhotos } from "./photos";

export const kinds = ["Coffee", "Restaurant", "Pub or bar", "Bakery", "Takeaway"] as const;
export type Kind = (typeof kinds)[number];

export type Visit = {
  id: string;
  /** The day of the visit, like 2026-12-23. */
  visitedOn: string;
  score: number;
  wouldGoBack?: boolean;
  had?: string;
  pricePence?: number;
  note?: string;
  /** File names, in the order they were added. */
  photos: string[];
};

export type Place = {
  id: string;
  name: string;
  kind: Kind;
  /** The average of its visits, as the spec asks, to one decimal place. */
  score: number;
  /** Newest first. */
  visits: [Visit, ...Visit[]];
};

/** Somewhere you want to try. A place is either this or a `Place` with visits, never both. */
export type Want = { id: string; name: string; kind: Kind; note?: string };

export type NewVisit = Omit<Visit, "id" | "visitedOn" | "photos"> & {
  place: { name: string; kind: Kind };
  visitedOn?: string;
  /** Where the prepared photos are now. They are copied, not moved. */
  photos?: string[];
};

type Row = {
  place_id: string;
  name: string;
  kind: Kind;
  id: string;
  visited_on: string;
  score: number;
  would_go_back: number | null;
  had: string | null;
  price_pence: number | null;
  note: string | null;
};

const toVisit = (row: Row, photos: string[] = []): Visit => ({
  id: row.id,
  visitedOn: row.visited_on,
  score: row.score,
  wouldGoBack: row.would_go_back === null ? undefined : row.would_go_back === 1,
  had: row.had ?? undefined,
  pricePence: row.price_pence ?? undefined,
  note: row.note ?? undefined,
  photos,
});

const average = (scores: number[]) =>
  Math.round((scores.reduce((sum, score) => sum + score, 0) / scores.length) * 10) / 10;

/** Highest score first. Between equals, the most recent visit first. */
function readPlaces(): Place[] {
  const rows = db.getAllSync<Row>(
    `SELECT visits.*, places.name, places.kind
     FROM visits JOIN places ON places.id = visits.place_id
     ORDER BY visited_on DESC, visits.created_at DESC, visits.rowid DESC`,
  );
  const photos = new Map<string, string[]>();
  for (const { visit_id, file } of db.getAllSync<{ visit_id: string; file: string }>(
    "SELECT visit_id, file FROM photos ORDER BY position",
  )) {
    photos.set(visit_id, [...(photos.get(visit_id) ?? []), file]);
  }
  const found = new Map<string, Place>();
  for (const row of rows) {
    const place = found.get(row.place_id);
    if (place) {
      place.visits.push(toVisit(row, photos.get(row.id)));
    } else {
      found.set(row.place_id, {
        id: row.place_id,
        name: row.name,
        kind: row.kind,
        score: row.score,
        visits: [toVisit(row, photos.get(row.id))],
      });
    }
  }
  const all = [...found.values()];
  for (const place of all) place.score = average(place.visits.map(({ score }) => score));
  return all.sort((a, b) => b.score - a.score);
}

/** Newest first. */
const readWants = (): Want[] =>
  db
    .getAllSync<{ id: string; name: string; kind: Kind; note: string | null }>(
      `SELECT places.id, places.name, places.kind, wants.note
       FROM wants JOIN places ON places.id = wants.place_id
       ORDER BY wants.created_at DESC, wants.rowid DESC`,
    )
    .map((row) => ({ ...row, note: row.note ?? undefined }));

let places = readPlaces();
let wants = readWants();
const listeners = new Set<() => void>();

export function reloadPlaces() {
  places = readPlaces();
  wants = readWants();
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const usePlaces = () => useSyncExternalStore(subscribe, () => places);
export const useWants = () => useSyncExternalStore(subscribe, () => wants);

/** A place's photos, those from its highest-scored visit first. */
export const photosOf = (place: Place) =>
  [...place.visits].sort((a, b) => b.score - a.score).flatMap(({ photos }) => photos);

export const sameName = (a: string, b: string) =>
  a.trim().toLocaleLowerCase("en-GB") === b.trim().toLocaleLowerCase("en-GB");

const newId = () => db.getAllSync<{ id: string }>("SELECT lower(hex(randomblob(16))) AS id")[0]!.id;

const addPlace = (id: string, { name, kind }: NewVisit["place"]) =>
  db.runSync("INSERT INTO places (id, name, kind) VALUES (?, ?, ?)", [id, name.trim(), kind]);

/** Saves on this phone. Refuses a name that's already in either tab. */
export function saveWant({ note, ...place }: Omit<Want, "id">) {
  if ([...places, ...wants].some(({ name }) => sameName(name, place.name))) {
    throw new Error("Already on the list");
  }
  const id = newId();
  db.withTransactionSync(() => {
    addPlace(id, place);
    db.runSync("INSERT INTO wants (place_id, note) VALUES (?, ?)", [id, note?.trim() || null]);
  });
  reloadPlaces();
}

export function removeWant(id: string) {
  db.withTransactionSync(() => {
    db.runSync("DELETE FROM wants WHERE place_id = ?", [id]);
    db.runSync("DELETE FROM places WHERE id = ? AND id NOT IN (SELECT place_id FROM visits)", [id]);
  });
  reloadPlaces();
}

/**
 * Saves on this phone, with its photos or not at all. A name already on the list adds a visit to
 * that place, and takes it off "Want to try".
 */
export function saveVisit(visit: NewVisit) {
  keepPhotos(visit.photos ?? [], (files) => insertVisit(visit, files));
  reloadPlaces();
}

function insertVisit(visit: NewVisit, files: string[]) {
  const known = [...places, ...wants].find((place) => sameName(place.name, visit.place.name));
  const placeId = known?.id ?? newId();
  const visitId = newId();
  db.withTransactionSync(() => {
    if (!known) addPlace(placeId, visit.place);
    db.runSync("DELETE FROM wants WHERE place_id = ?", [placeId]);
    db.runSync(
      `INSERT INTO visits (id, place_id, visited_on, score, would_go_back, had, price_pence, note)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        visitId,
        placeId,
        visit.visitedOn ?? today(),
        visit.score,
        visit.wouldGoBack === undefined ? null : Number(visit.wouldGoBack),
        visit.had?.trim() || null,
        visit.pricePence ?? null,
        visit.note?.trim() || null,
      ],
    );
    files.forEach((file, position) =>
      db.runSync("INSERT INTO photos (file, visit_id, position) VALUES (?, ?, ?)", [
        file,
        visitId,
        position,
      ]),
    );
  });
}

/** Today where the phone is, not in UTC, so a late dinner keeps its own date. */
export function today(now = new Date()) {
  const two = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

export function dayName(visitedOn: string) {
  if (visitedOn === today()) return "Today";
  const [year = 0, month = 1, day = 1] = visitedOn.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    ...(year === new Date().getFullYear() ? {} : { year: "numeric" }),
  });
}

/** Reads "12", "12.5" or "£12.50" as pence. Undefined means it isn't a price. */
export function toPence(text: string) {
  const match = /^£?\s*(\d{1,4})(?:[.,](\d{1,2}))?$/.exec(text.trim());
  if (!match) return undefined;
  return Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
}

export const toPounds = (pence: number) => `£${(pence / 100).toFixed(2)}`;
