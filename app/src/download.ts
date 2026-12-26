import { File, Paths } from "expo-file-system";
import { Share } from "react-native";
import { readAccount } from "./account";
import { diaryPage } from "./download-page";
import { type Audience, readLists } from "./lists";
import { readStatus } from "./outbox";
import { clearDownload, downloadFolder, photoUri } from "./photos";
import { today } from "./places";
import { readRecords, type SavedPlace, type SavedVisit, type SavedWant } from "./records";
import { writeZip } from "./zip";

// "Download my diary": a copy to keep, which the app never reads back. It is built only from this
// person's own records. What others wrote is in the answers that lists.ts keeps, and of those it
// takes nothing but the names of this person's own lists.

/** What `tastediary.json` holds. People keep these files, so only ever add to it. */
export type Download = {
  app: "TasteDiary";
  madeOn: string;
  places: SavedPlace[];
  /** `photos` are paths inside the zip. */
  visits: (Omit<SavedVisit, "wouldGoBack"> & { photosMissing: number })[];
  wants: SavedWant[];
  lists: { id: string; name: string; audience: Audience }[];
};

/** An app it was sent to may still be reading it after the share sheet closes. */
const keptFor = 5 * 60 * 1000;
let clearing: ReturnType<typeof setTimeout> | undefined;

/** Photos in the diary without a file here: still on their way from the account, or gone. */
export function photosNotHere() {
  const missing = readRecords()
    .visits.flatMap(({ photos }) => photos)
    .filter((name) => !new File(photoUri(name)).exists);
  const coming = missing.filter((name) => readStatus().photosToFetch.has(name)).length;
  return { coming, lost: missing.length - coming };
}

/** Puts the whole diary in one file, and opens the share sheet with it. */
export async function shareDiary() {
  clearTimeout(clearing);
  clearDownload();
  const zip = new File(Paths.cache, downloadFolder, `TasteDiary ${today()}.zip`);
  let isShared = false;
  try {
    await writeDiary(zip);
    // Signing out meanwhile took it away with the diary.
    if (!zip.exists) return;
    const { action } = await Share.share({ url: zip.uri });
    isShared = action === Share.sharedAction;
  } finally {
    if (isShared) clearing = setTimeout(clearDownload, keptFor);
    else clearDownload();
  }
}

async function writeDiary(zip: File) {
  const { places, visits, wants } = readRecords();
  const me = readAccount()?.profile.id;
  const lists = readLists()
    .lists.filter(({ ownerId }) => ownerId === me)
    .map(({ id, name, audience }) => ({ id, name, audience }));
  const own = (ids: string[] = []) => ids.filter((id) => lists.some((list) => list.id === id));
  const nameOf = new Map(places.map(({ id, name }) => [id, name]));
  const nextPath = photoPaths();
  await writeZip(zip, async (add) => {
    const diary: Download = {
      app: "TasteDiary",
      madeOn: today(),
      places,
      visits: [],
      wants: wants.map((want) => ({ ...want, lists: own(want.lists) })),
      lists,
    };
    for (const visit of visits) {
      const photos: string[] = [];
      for (const name of visit.photos) {
        const bytes = await readPhoto(name);
        if (!bytes) continue;
        const path = nextPath(visit.visitedOn, nameOf.get(visit.placeId) ?? "");
        await add(path, bytes);
        photos.push(path);
      }
      const photosMissing = visit.photos.length - photos.length;
      // No longer asked or shown, so not here either.
      const { wouldGoBack: _, ...rest } = visit;
      diary.visits.push({ ...rest, lists: own(visit.lists), photos, photosMissing });
    }
    // Last, because only now is it known which photos are in it.
    const text = new TextEncoder();
    await add("My diary.html", text.encode(diaryPage(diary)));
    await add("tastediary.json", text.encode(JSON.stringify(diary, null, 2)));
  });
}

/** Undefined for one that isn't here, which mustn't stop the rest. */
async function readPhoto(name: string) {
  const file = new File(photoUri(name));
  if (!file.exists) return undefined;
  try {
    return await file.bytes();
  } catch (error) {
    console.error(error);
    return undefined;
  }
}

/** Names photos "2026-01-02 Test Café 1.jpg", so that they make sense without the page too. */
function photoPaths() {
  const used = new Map<string, number>();
  return (day: string, place: string) => {
    // Without what Windows or a Mac can't have in a file's name.
    const plain = place
      .normalize("NFC")
      .replace(/[\p{C}/\\:*?"<>|]+/gu, " ")
      .replace(/\s+/g, " ")
      .trim();
    const name = `${day} ${Array.from(plain).slice(0, 40).join("")}`.trim();
    // Both take "Shed" and "shed" for the same file.
    const key = name.toLowerCase();
    const count = (used.get(key) ?? 0) + 1;
    used.set(key, count);
    return `photos/${name} ${count}.jpg`;
  };
}
