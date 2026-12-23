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

let places = readPlaces();
const listeners = new Set<() => void>();

export function reloadPlaces() {
  places = readPlaces();
  for (const listener of listeners) listener();
}

export const usePlaces = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => places,
  );

/** A place's photos, those from its highest-scored visit first. */
export const photosOf = (place: Place) =>
  [...place.visits].sort((a, b) => b.score - a.score).flatMap(({ photos }) => photos);

export const sameName = (a: string, b: string) =>
  a.trim().toLocaleLowerCase("en-GB") === b.trim().toLocaleLowerCase("en-GB");

const newId = () => db.getAllSync<{ id: string }>("SELECT lower(hex(randomblob(16))) AS id")[0]!.id;

/** Saves on this phone, with its photos or not at all. A name already on the list adds a visit to that place. */
export function saveVisit(visit: NewVisit) {
  keepPhotos(visit.photos ?? [], (files) => insertVisit(visit, files));
  reloadPlaces();
}

function insertVisit(visit: NewVisit, files: string[]) {
  const known = places.find((place) => sameName(place.name, visit.place.name));
  const placeId = known?.id ?? newId();
  const visitId = newId();
  db.withTransactionSync(() => {
    if (!known) {
      db.runSync("INSERT INTO places (id, name, kind) VALUES (?, ?, ?)", [
        placeId,
        visit.place.name.trim(),
        visit.place.kind,
      ]);
    }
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
