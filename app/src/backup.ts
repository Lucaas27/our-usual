import { File, Paths } from "expo-file-system";
import { strFromU8, strToU8 } from "fflate";
import { useMemo } from "react";
import { Platform, Share } from "react-native";
import { db } from "./db";
import { clearCopies, copiesFolder, deletePhoto, photoUri, writePhoto } from "./photos";
import { hasAccountHere, noteChange, sendPhotos, takeOffWants, timeOf, wantKey } from "./outbox";
import { newId, reloadPlaces, today, usePlaces, useWants } from "./places";
import {
  insertRecord,
  isListOf,
  isPlace,
  isRecord,
  isVisit,
  isWant,
  placeFinder,
  readRecords,
  type SavedPlace,
  type SavedVisit,
  type SavedWant,
} from "./records";
import { openZip, writeZip } from "./zip";

// Raise `version` for anything an older app would get wrong.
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
  const copy: Copy = { app: "TasteDiary", version: 1, savedOn: today(), ...readRecords() };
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
  const now = new Map(readRecords().visits.map((visit) => [visit.id, JSON.stringify(visit)]));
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
  // With an account, asking for a visit back counts as a change made now. Without one, it's as old
  // as the visit, so that an account signed in to later keeps anything newer.
  const now = hasAccountHere() ? Date.now() : undefined;
  db.withTransactionSync(() => {
    const saved = new Map(copy.places.map((place) => [place.id, place]));
    const { find, findOrAdd } = placeFinder();
    for (const visit of visits) {
      const placeId = findOrAdd(saved.get(visit.placeId)!);
      // The same as logging a visit: somewhere you've been is no longer somewhere to try.
      if (takeOffWants(placeId)) moved += 1;
      const changedAt = noteChange("visit", visit.id, { at: now ?? timeOf(visit.createdAt) });
      insertRecord(visit, placeId, { changedAt, inCopy: true });
      sendPhotos(visit.photos);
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
      const match = find(place);
      if (match && taken.has(match)) continue;
      const placeId = findOrAdd(place);
      taken.add(placeId);
      db.runSync("INSERT INTO wants (place_id, note, created_at, changed_at) VALUES (?, ?, ?, ?)", [
        placeId,
        want.note ?? null,
        want.createdAt,
        noteChange("want", wantKey(place), { at: now ?? timeOf(want.createdAt) }),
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
