import { useSyncExternalStore } from "react";
import { db } from "./db";
import { deletePhoto, keepPhotos, photoUri } from "./photos";
import type { Position } from "./squares";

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

/** What is kept about a place itself, so it stays even if the place leaves the public data. */
export type PlaceInfo = {
  name: string;
  kind: Kind;
  /** Overture's ID. A place added by hand, or before the app knew real places, has none. */
  overtureId?: string;
  address?: string;
  position?: Position;
};

type OnList = PlaceInfo & {
  id: string;
  /** Another place on your lists has the same name, so its address must be shown. */
  sharesName: boolean;
};

export type Place = OnList & {
  /** The average of its visits, as the spec asks, to one decimal place. */
  score: number;
  /** Newest first. */
  visits: [Visit, ...Visit[]];
};

/** Somewhere you want to try. A place is either this or a `Place` with visits, never both. */
export type Want = OnList & { note?: string };

export type NewVisit = Omit<Visit, "id" | "visitedOn" | "photos"> & {
  /** A place already on a list, by its ID here, or a new one. */
  place: PlaceInfo | { id: string };
  visitedOn?: string;
  /** Where the prepared photos are now. They are copied, not moved. */
  photos?: string[];
};

type PlaceColumns = {
  place_id: string;
  name: string;
  kind: Kind;
  overture_id: string | null;
  address: string | null;
  longitude: number | null;
  latitude: number | null;
};

const placeColumns = `places.name, places.kind, places.overture_id, places.address,
  places.longitude, places.latitude`;

const toOnList = (row: PlaceColumns): OnList => ({
  id: row.place_id,
  name: row.name,
  kind: row.kind,
  overtureId: row.overture_id ?? undefined,
  address: row.address ?? undefined,
  position:
    row.longitude === null || row.latitude === null
      ? undefined
      : { longitude: row.longitude, latitude: row.latitude },
  sharesName: false,
});

type Row = PlaceColumns & {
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
    `SELECT visits.*, ${placeColumns}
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
        ...toOnList(row),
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
    .getAllSync<PlaceColumns & { note: string | null }>(
      `SELECT wants.place_id, wants.note, ${placeColumns}
       FROM wants JOIN places ON places.id = wants.place_id
       ORDER BY wants.created_at DESC, wants.rowid DESC`,
    )
    .map((row) => ({ ...toOnList(row), note: row.note ?? undefined }));

let places: Place[] = [];
let wants: Want[] = [];
const listeners = new Set<() => void>();
reloadPlaces();

export function reloadPlaces() {
  places = readPlaces();
  wants = readWants();
  const byName = new Map<string, OnList>();
  for (const place of [...places, ...wants]) {
    const other = byName.get(plainName(place.name));
    if (other) other.sharesName = place.sharesName = true;
    byName.set(plainName(place.name), place);
  }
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

function plainName(name: string) {
  return name.trim().toLocaleLowerCase("en-GB");
}

/**
 * Real places are the same only when their IDs are, because branches of a chain share a name.
 * The name decides only between two places that have no ID.
 */
export const samePlace = (a: PlaceInfo, b: PlaceInfo) =>
  a.overtureId || b.overtureId
    ? a.overtureId === b.overtureId
    : plainName(a.name) === plainName(b.name);

/** The address of a place that could be confused with another on your lists. */
export const addressToTellApart = (place: Place | Want) =>
  place.sharesName ? (place.address ?? "No address") : undefined;

const newId = () => db.getAllSync<{ id: string }>("SELECT lower(hex(randomblob(16))) AS id")[0]!.id;

const addPlace = (id: string, { name, kind, overtureId, address, position }: PlaceInfo) =>
  db.runSync(
    `INSERT INTO places (id, name, kind, overture_id, address, longitude, latitude)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      name.trim(),
      kind,
      overtureId ?? null,
      address?.trim() || null,
      position?.longitude ?? null,
      position?.latitude ?? null,
    ],
  );

/** Saves on this phone. Refuses a place that's already in either tab. */
export function saveWant({ note, ...place }: PlaceInfo & { note?: string }) {
  if ([...places, ...wants].some((other) => samePlace(other, place))) {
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
 * Saves on this phone, with its photos or not at all. A place already on the list gets another
 * visit, and comes off "Want to try".
 */
export function saveVisit(visit: NewVisit) {
  keepPhotos(visit.photos ?? [], (files) => insertVisit(visit, files));
  reloadPlaces();
}

/** Deletes a visit and its photos for good. A place with no visits left comes off the list. */
export function deleteVisit(id: string) {
  const place = places.find(({ visits }) => visits.some((visit) => visit.id === id));
  const visit = place?.visits.find((candidate) => candidate.id === id);
  if (!place || !visit) return;
  db.withTransactionSync(() => {
    db.runSync("DELETE FROM visits WHERE id = ?", [id]);
    db.runSync("DELETE FROM places WHERE id = ? AND id NOT IN (SELECT place_id FROM visits)", [
      place.id,
    ]);
  });
  // Only once the visit is gone, so that a visit that stays never loses its photos.
  for (const name of visit.photos) deletePhoto(photoUri(name));
  reloadPlaces();
}

function insertVisit(visit: NewVisit, files: string[]) {
  const { place } = visit;
  const known = [...places, ...wants].find((other) =>
    "id" in place ? other.id === place.id : samePlace(other, place),
  );
  if (!known && "id" in place) throw new Error("No longer on the list");
  const placeId = known?.id ?? newId();
  const visitId = newId();
  db.withTransactionSync(() => {
    if (!("id" in place)) {
      if (!known) addPlace(placeId, place);
      else if (!known.position && place.position) {
        // Somewhere saved with only a name gets its pin the next time.
        db.runSync("UPDATE places SET longitude = ?, latitude = ? WHERE id = ?", [
          place.position.longitude,
          place.position.latitude,
          placeId,
        ]);
      }
    }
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
