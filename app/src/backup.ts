import { File, Paths } from "expo-file-system";
import { strFromU8, strToU8 } from "fflate";
import { useMemo } from "react";
import { Platform, Share } from "react-native";
import { db } from "./db";
import { clearCopies, copiesFolder, deletePhoto, maxPhotos, photoUri, writePhoto } from "./photos";
import {
  type Kind,
  kinds,
  newId,
  reloadPlaces,
  samePlace,
  today,
  usePlaces,
  useWants,
} from "./places";
import { openZip, writeZip } from "./zip";

// What a copy holds. Copies live for years outside the app, so never change what these fields
// mean. Raise `version` for anything an older app would get wrong.
type SavedPlace = {
  id: string;
  name: string;
  kind: Kind;
  overtureId?: string;
  address?: string;
  position?: { longitude: number; latitude: number };
  createdAt: string;
};
type SavedVisit = {
  id: string;
  placeId: string;
  visitedOn: string;
  score: number;
  wouldGoBack?: boolean;
  pricePence?: number;
  note?: string;
  dishes: string[];
  people: string[];
  photos: string[];
  createdAt: string;
};
type SavedWant = { placeId: string; note?: string; createdAt: string };
type Copy = {
  app: "TasteDiary";
  version: 1;
  savedOn: string;
  places: SavedPlace[];
  visits: SavedVisit[];
  wants: SavedWant[];
};

const listName = "tastediary.json";
// The clipboard and paper would count as saved, but can't be restored from.
const notKept = [
  "com.apple.UIKit.activity.CopyToPasteboard",
  "com.apple.UIKit.activity.Print",
  "com.apple.UIKit.activity.AssignToContact",
];
const photoPath = (name: string) => `photos/${name}`;

function readEverything(): Copy {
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
  const people = inOrder("companions", "name");
  const photos = inOrder("photos", "file");
  return {
    app: "TasteDiary",
    version: 1,
    savedOn: today(),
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
      .map((row) => ({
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
        created_at: string;
      }>("SELECT * FROM visits ORDER BY rowid")
      .map((row) => ({
        id: row.id,
        placeId: row.place_id,
        visitedOn: row.visited_on,
        score: row.score,
        wouldGoBack: row.would_go_back === null ? undefined : row.would_go_back === 1,
        pricePence: row.price_pence ?? undefined,
        note: row.note ?? undefined,
        dishes: dishes(row.id),
        people: people(row.id),
        photos: photos(row.id),
        createdAt: row.created_at,
      })),
    wants: db
      .getAllSync<{ place_id: string; note: string | null; created_at: string }>(
        "SELECT * FROM wants ORDER BY rowid",
      )
      .map((row) => ({
        placeId: row.place_id,
        note: row.note ?? undefined,
        createdAt: row.created_at,
      })),
  };
}

let saving: Promise<boolean> | undefined;

/**
 * Makes a copy of everything and opens the share sheet. False means it wasn't kept anywhere.
 * Asking again while one is being made waits for that one, because both would write the same file.
 */
export function saveCopy() {
  saving ??= makeCopy().finally(() => {
    saving = undefined;
  });
  return saving;
}

async function makeCopy() {
  const copy = readEverything();
  const photos = copy.visits
    .flatMap((visit) => visit.photos)
    .map((name) => ({ name, file: new File(photoUri(name)) }))
    // One lost picture shouldn't stop the rest from being saved.
    .filter(({ file }) => file.exists);
  clearCopies();
  const zip = new File(Paths.cache, copiesFolder, `TasteDiary ${copy.savedOn}.zip`);
  await writeZip(zip, [
    { name: listName, read: async () => strToU8(JSON.stringify(copy)) },
    ...photos.map(({ name, file }) => ({ name: photoPath(name), read: () => file.bytes() })),
  ]);
  // It stays until the next start, because an app it was sent to may still be reading it.
  const { action } = await Share.share({ url: zip.uri }, { excludedActivityTypes: notKept });
  if (action !== Share.sharedAction) return false;
  markCopied(copy);
  return true;
}

function markCopied(copy: Copy) {
  // Someone can change a visit while the copy is being made. That change isn't in it.
  const now = new Map(readEverything().visits.map((visit) => [visit.id, JSON.stringify(visit)]));
  db.withTransactionSync(() => {
    for (const visit of copy.visits) {
      if (now.get(visit.id) === JSON.stringify(visit)) {
        db.runSync("UPDATE visits SET in_copy = 1 WHERE id = ?", [visit.id]);
      }
    }
    db.runSync("INSERT OR REPLACE INTO last_copy (id, saved_on) VALUES (1, ?)", [copy.savedOn]);
  });
  reloadPlaces();
}

/** How much a lost phone would lose. */
export function useCopyStatus() {
  const places = usePlaces();
  const wants = useWants();
  return useMemo(() => {
    const visits = places.flatMap((place) => place.visits);
    const [last] = db.getAllSync<{ saved_on: string }>("SELECT saved_on FROM last_copy");
    const [missing] = db.getAllSync<{ count: number }>(
      "SELECT count(*) AS count FROM visits WHERE in_copy = 0",
    );
    return {
      isEmpty: places.length + wants.length === 0,
      places: places.length + wants.length,
      visits: visits.length,
      photos: visits.flatMap(({ photos }) => photos).length,
      notCopied: missing?.count ?? 0,
      lastSaved: last?.saved_on,
    };
  }, [places, wants]);
}

/** The file isn't one of ours, is damaged, or comes from a newer app. */
export class CopyProblem extends Error {
  constructor(readonly reason: "unreadable" | "newer") {
    super(reason);
  }
}

/** Lets someone choose a copy, then adds what's missing. Undefined means they chose nothing. */
export async function restoreCopy() {
  const { result: file } = await File.pickFileAsync({ mimeTypes: "application/zip" });
  if (!file) return undefined;
  try {
    return await addMissing(file);
  } finally {
    // iPhone hands over a duplicate. Elsewhere this could be the only copy.
    if (Platform.OS === "ios") deletePhoto(file.uri);
  }
}

async function addMissing(file: File) {
  const zip = await openZip(file).catch(() => {
    throw new CopyProblem("unreadable");
  });
  // Files made here are deleted again unless everything is saved.
  const made: string[] = [];
  try {
    // Zipping the unpacked folder again puts the folder's name in front of every file.
    const list = zip.names.find((name) => name === listName || name.endsWith(`/${listName}`));
    const folder = list?.slice(0, -listName.length) ?? "";
    const copy = await readCopy(zip, folder);
    const here = new Set(
      db.getAllSync<{ id: string }>("SELECT id FROM visits").map(({ id }) => id),
    );
    const visits: SavedVisit[] = [];
    let lostPhotos = 0;
    for (const visit of copy.visits) {
      if (here.has(visit.id)) continue;
      here.add(visit.id);
      const photos: string[] = [];
      for (const name of visit.photos) {
        const bytes = await zip.read(folder + photoPath(name)).catch(() => undefined);
        if (!bytes || !isJpeg(bytes)) {
          lostPhotos += 1;
          continue;
        }
        // A new name, so that it can never replace a photo that's already here.
        const saved = `${newId()}.jpg`;
        made.push(photoUri(saved));
        await writePhoto(saved, bytes);
        photos.push(saved);
      }
      visits.push({ ...visit, photos });
    }
    const added = addRows(copy, visits);
    made.length = 0;
    reloadPlaces();
    return { visits: visits.length, ...added, lostPhotos };
  } finally {
    zip.close();
    for (const uri of made) deletePhoto(uri);
  }
}

const isJpeg = (bytes: Uint8Array) => bytes[0] === 0xff && bytes[1] === 0xd8;

/** Adds to the database, all or nothing. Returns how many places to try it added, and moved to "Been". */
function addRows(copy: Copy, visits: SavedVisit[]) {
  let wants = 0;
  let moved = 0;
  db.withTransactionSync(() => {
    const known = db
      .getAllSync<{ id: string; name: string; overture_id: string | null }>(
        "SELECT id, name, overture_id FROM places",
      )
      .map(({ id, name, overture_id }) => ({ id, name, overtureId: overture_id ?? undefined }));
    const saved = new Map(copy.places.map((place) => [place.id, place]));
    /** The same place here, which may have another ID if it was typed in again on a new phone. */
    const placeHere = (id: string) => {
      const place = saved.get(id)!;
      const match =
        known.find((other) => other.id === id) ??
        known.find((other) => samePlace({ ...other, kind: place.kind }, place));
      if (match) return match.id;
      db.runSync(
        `INSERT INTO places (id, name, kind, overture_id, address, longitude, latitude, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          place.name,
          place.kind,
          place.overtureId ?? null,
          place.address ?? null,
          place.position?.longitude ?? null,
          place.position?.latitude ?? null,
          place.createdAt,
        ],
      );
      known.push({ id, name: place.name, overtureId: place.overtureId });
      return id;
    };
    for (const visit of visits) {
      const placeId = placeHere(visit.placeId);
      // The same as logging a visit: somewhere you've been is no longer somewhere to try.
      moved += db.runSync("DELETE FROM wants WHERE place_id = ?", [placeId]).changes;
      db.runSync(
        `INSERT INTO visits
           (id, place_id, visited_on, score, would_go_back, price_pence, note, created_at, in_copy)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        [
          visit.id,
          placeId,
          visit.visitedOn,
          visit.score,
          visit.wouldGoBack === undefined ? null : Number(visit.wouldGoBack),
          visit.pricePence ?? null,
          visit.note ?? null,
          visit.createdAt,
        ],
      );
      const extras = { dishes: visit.dishes, companions: visit.people, photos: visit.photos };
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
    const taken = new Set(
      db
        .getAllSync<{ id: string }>(
          "SELECT place_id AS id FROM visits UNION SELECT place_id FROM wants",
        )
        .map(({ id }) => id),
    );
    for (const want of copy.wants) {
      // Asking adds the place, so check first that it would have a use.
      const place = saved.get(want.placeId)!;
      const match = known.find(
        (other) => other.id === place.id || samePlace({ ...other, kind: place.kind }, place),
      );
      if (match && taken.has(match.id)) continue;
      const placeId = placeHere(want.placeId);
      taken.add(placeId);
      db.runSync("INSERT INTO wants (place_id, note, created_at) VALUES (?, ?, ?)", [
        placeId,
        want.note ?? null,
        want.createdAt,
      ]);
      wants += 1;
    }
  });
  return { wants, moved };
}

/** Reads and checks the whole list before anything is added. */
async function readCopy(zip: Awaited<ReturnType<typeof openZip>>, folder: string): Promise<Copy> {
  let copy: unknown;
  try {
    const bytes = await zip.read(folder + listName);
    copy = JSON.parse(strFromU8(bytes ?? new Uint8Array()));
  } catch {
    throw new CopyProblem("unreadable");
  }
  if (!isRecord(copy) || copy.app !== "TasteDiary" || typeof copy.version !== "number") {
    throw new CopyProblem("unreadable");
  }
  if (copy.version > 1) throw new CopyProblem("newer");
  const { places, visits, wants } = copy;
  if (!isListOf(places, isPlace) || !isListOf(visits, isVisit) || !isListOf(wants, isWant)) {
    throw new CopyProblem("unreadable");
  }
  const ids = new Set(places.map(({ id }) => id));
  if (![...visits, ...wants].every(({ placeId }) => ids.has(placeId))) {
    throw new CopyProblem("unreadable");
  }
  return { ...(copy as Copy), places, visits, wants };
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isListOf = <T>(value: unknown, isOne: (item: unknown) => item is T): value is T[] =>
  Array.isArray(value) && value.every(isOne);
const isText = (value: unknown): value is string =>
  typeof value === "string" && value.trim() !== "" && value.length <= 2000;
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
const isBetween = (value: unknown, low: number, high: number) =>
  typeof value === "number" && value >= low && value <= high;

const isPosition = (value: unknown): value is SavedPlace["position"] =>
  isRecord(value) && isBetween(value.longitude, -180, 180) && isBetween(value.latitude, -90, 90);
const isPlace = (value: unknown): value is SavedPlace =>
  isRecord(value) &&
  isId(value.id) &&
  isText(value.name) &&
  kinds.includes(value.kind as Kind) &&
  isMissingOr(value.overtureId, isText) &&
  isMissingOr(value.address, isText) &&
  isMissingOr(value.position, isPosition) &&
  isText(value.createdAt);
const isVisit = (value: unknown): value is SavedVisit =>
  isRecord(value) &&
  isId(value.id) &&
  isId(value.placeId) &&
  isDay(value.visitedOn) &&
  isBetween(value.score, 1, 10) &&
  (value.wouldGoBack === undefined || typeof value.wouldGoBack === "boolean") &&
  (value.pricePence === undefined ||
    (Number.isInteger(value.pricePence) && isBetween(value.pricePence, 0, 1e9))) &&
  isMissingOr(value.note, isText) &&
  isListOf(value.dishes, isText) &&
  isListOf(value.people, isText) &&
  isListOf(value.photos, isPhotoName) &&
  value.photos.length <= maxPhotos &&
  isText(value.createdAt);
const isWant = (value: unknown): value is SavedWant =>
  isRecord(value) &&
  isId(value.placeId) &&
  isMissingOr(value.note, isText) &&
  isText(value.createdAt);
