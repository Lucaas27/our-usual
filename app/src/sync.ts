import { File } from "expo-file-system";
import { Alert, AppState } from "react-native";
import {
  call,
  deleteAccount,
  forgetAccount,
  readAccount,
  send,
  signOut,
  whenAccountChanges,
  whenAccountDeleted,
} from "./account";
import { db, fromLists } from "./db";
import { forgetDraft } from "./draft";
import {
  forgetRefused,
  askAgainAfterUpdate,
  forgetUnread,
  forgetWaiting,
  noteRefused,
  noteRoomForPhotos,
  noteTry,
  noteUnread,
  readWaiting,
  whyRefused,
  accountHere,
  fetchPhotos,
  finishJob,
  type Kind,
  noteChange,
  photoJobs,
  readStatus,
  readWantRows,
  refreshStatus,
  setAccountHere,
  takeOffWants,
  wantKey,
  whenChanged,
} from "./outbox";
import { clearLeftoverPhotos, deletePhoto, photoUri, writePhoto } from "./photos";
import { reloadPlaces } from "./places";
import {
  insertRecord,
  isPlace,
  isRecord,
  isVisit,
  isWant,
  placeFinder,
  readRecords,
  unknownIn,
  type VisitBody,
  type WantBody,
  withUnknown,
} from "./records";

// Copies the diary to the account and back. Each visit or place to try travels whole, with its
// place inside, so that one never waits for another. The words go first and the photos after.

/** A body of null means it was deleted. */
type Change = { id: string; kind: Kind; changedAt: number; body: unknown };

const atOnce = 25;
const retryAfter = [10, 30, 60, 300];

let running: Promise<void> | undefined;
let again = false;
let failures = 0;
/** Something was deleted or changed, so what a full account refused may fit now. */
let mayHaveRoom = false;
/** The account had no room for the last photo. */
let photosMustWait = false;
let timer: ReturnType<typeof setTimeout> | undefined;

/** Whoever is signed in, unless they are still making the account and haven't accepted the rules. */
function readyAccount() {
  const account = readAccount();
  return account?.profile.rules?.isNew ? undefined : account;
}

let isListening = false;

/** Starts keeping the account and this phone the same, when the app starts or starts afresh. */
export function startSync() {
  if (!isListening) listen();
  void sync();
}

function listen() {
  isListening = true;
  whenChanged(() => later(1));
  let key = readyAccount()?.key;
  whenAccountChanges(() => {
    const now = readyAccount()?.key;
    if (now !== key && now) void sync();
    key = now;
  });
  AppState.addEventListener("change", (state) => {
    if (state === "active") void sync();
  });
}

function later(seconds: number) {
  if (!readyAccount()) return;
  clearTimeout(timer);
  timer = setTimeout(() => void sync(), seconds * 1000);
}

/** Sends and fetches everything there is. Asking while it runs makes it go round once more. */
export function sync() {
  if (!readyAccount()) return Promise.resolve();
  again = true;
  running ??= run().finally(() => {
    running = undefined;
  });
  return running;
}

async function run() {
  clearTimeout(timer);
  refreshStatus("working");
  try {
    while (again) {
      again = false;
      await goRound();
    }
    failures = 0;
    noteTry();
    refreshStatus("quiet");
  } catch (error) {
    if (error instanceof SignedOut || !readAccount()) return refreshStatus("quiet");
    // Usually no signal. What's left stays in the outbox.
    noteTry();
    refreshStatus("behind");
    later(retryAfter[Math.min(failures, retryAfter.length - 1)]!);
    failures += 1;
  }
}

/** Signed out, or in as someone else, while an answer was on its way. */
class SignedOut extends Error {}

async function goRound() {
  const account = readAccount();
  if (!account) return;
  const check = () => {
    if (readAccount()?.key !== account.key) throw new SignedOut();
  };
  settleIn(account.profile.id);
  await sendChanges(check);
  if (mayHaveRoom) await sendRefused(check);
  askAgainAfterUpdate();
  await fetchChanges(check);
  await sendPhotoFiles(check);
  await fetchPhotoFiles(check);
}

/** The first time someone signs in here, everything on the phone is new to their account. */
function settleIn(personId: string) {
  const here = accountHere();
  if (here?.personId === personId) return;
  forgetRefused();
  photosMustWait = false;
  db.withTransactionSync(() => {
    forgetWaiting();
    // What was deleted before is no reason to delete it from this account.
    const kept = new Set(readRecords().visits.map(({ id }) => id));
    for (const { key } of readWantRows()) kept.add(key);
    for (const { id } of db.getAllSync<{ id: string }>("SELECT id FROM unsent")) {
      if (!kept.has(id)) db.runSync("DELETE FROM unsent WHERE id = ?", [id]);
    }
    if (here) {
      // Whoever was here before ticked these. The next person may be in the same lists, and would
      // share things there without choosing to. What this version doesn't know may be such a choice.
      db.runSync("UPDATE visits SET lists = '[]', note_shared = 0, unknown = '{}'");
      db.runSync("UPDATE wants SET lists = '[]', unknown = '{}'");
      // What was sent to the last account must be sent again to this one.
      db.runSync(
        "INSERT OR IGNORE INTO unsent (id, kind, changed_at) SELECT id, 'visit', changed_at FROM visits",
      );
      for (const { key, changed_at } of readWantRows()) {
        db.runSync("INSERT OR IGNORE INTO unsent (id, kind, changed_at) VALUES (?, 'want', ?)", [
          key,
          changed_at,
        ]);
      }
      db.runSync("INSERT OR IGNORE INTO photo_jobs (file, job) SELECT file, 'send' FROM photos");
    }
    db.runSync("DELETE FROM unread");
    setAccountHere({ personId, seen: 0 });
  });
}

async function sendChanges(check: () => void) {
  await sendAll(
    readUnsent().filter(({ id, changedAt }) => !whyRefused(id, changedAt)),
    check,
  );
}

async function sendRefused(check: () => void) {
  mayHaveRoom = false;
  photosMustWait = false;
  await sendAll(
    readUnsent().filter(({ id, changedAt }) => whyRefused(id, changedAt) === "full"),
    check,
  );
}

async function sendAll(changes: Change[], check: () => void) {
  for (let from = 0; from < changes.length; from += atOnce) {
    await sendSome(changes.slice(from, from + atOnce), check);
  }
}

async function sendSome(changes: Change[], check: () => void) {
  const response = await send("POST", "/diary/changes", { changes });
  check();
  const full = await readFullAnswer(response);
  check();
  if (!full && (response.status === 400 || response.status === 413)) {
    // One that the server can't take mustn't hold up the rest. It stays in the outbox.
    if (changes.length > 1) {
      for (const change of changes) await sendSome([change], check);
      return;
    }
    const [{ id, changedAt }] = changes as [Change];
    noteRefused(id, changedAt, "wrong");
    return console.error("The account refused", id);
  }
  if (!full && !response.ok) await failed();
  const refused = new Set(full?.refused);
  for (const { id, changedAt } of changes) if (refused.has(id)) noteRefused(id, changedAt, "full");
  const taken = changes.filter(({ id }) => !refused.has(id));
  if (taken.length > 0) mayHaveRoom = true;
  db.withTransactionSync(() => {
    for (const { id, changedAt } of taken) {
      // Changed again while it was being sent: the new change still has to go.
      db.runSync("DELETE FROM unsent WHERE id = ? AND changed_at = ?", [id, changedAt]);
    }
  });
  refreshStatus();
}

/** Says so if the account is full, and which changes it had no room for. The rest are saved. */
async function readFullAnswer(response: Response) {
  if (response.status !== 413) return undefined;
  const answer: unknown = await response.json().catch(() => undefined);
  if (!isRecord(answer) || answer.error !== "account_full") return undefined;
  return { refused: Array.isArray(answer.refused) ? (answer.refused as unknown[]) : [] };
}

/** Asks who is signed in, which signs the phone out if nobody is, then gives up for now. */
async function failed(): Promise<never> {
  await call("GET", "/me");
  throw new Error("The account didn't answer properly");
}

function readUnsent(): Change[] {
  const { places, visits, wants } = readRecords();
  const place = new Map(places.map((one) => [one.id, one]));
  const unknown = new Map(
    db
      .getAllSync<{ id: string; unknown: string }>(
        "SELECT id, unknown FROM visits UNION ALL SELECT place_id, unknown FROM wants",
      )
      .map((row) => [row.id, row.unknown]),
  );
  const bodies = new Map<string, VisitBody | WantBody>();
  for (const { id, placeId, ...visit } of visits) {
    bodies.set(id, withUnknown({ ...visit, place: place.get(placeId)! }, unknown.get(id)!));
  }
  for (const { placeId, ...want } of wants) {
    const body = { ...want, place: place.get(placeId)! };
    bodies.set(wantKey(body.place), withUnknown(body, unknown.get(placeId)!));
  }
  return readWaiting().map(({ id, kind, changed_at }) => ({
    id,
    kind,
    changedAt: changed_at,
    body: bodies.get(id) ?? null,
  }));
}

async function fetchChanges(check: () => void) {
  for (let more = true; more;) {
    const { personId, seen } = accountHere()!;
    const page = (await call("GET", `/diary/changes?since=${seen}`)) as {
      changes: Change[];
      next: number;
      more: boolean;
    };
    check();
    const gone: string[] = [];
    db.withTransactionSync(() => {
      for (const change of page.changes) gone.push(...take(change, seen));
      setAccountHere({ personId, seen: page.next });
    });
    // Only once nothing on this phone uses them.
    for (const name of gone) deletePhoto(photoUri(name));
    if (page.changes.length > 0) reloadPlaces();
    // Another phone made room, so go round again for what was refused.
    if (readStatus().full && page.changes.some(({ body }) => body === null)) {
      mayHaveRoom = true;
      again = true;
    }
    more = page.more;
  }
}

/**
 * Makes one change from the account here too, or leaves everything as it was and remembers to ask
 * for it again. One that this phone can't take mustn't hold up the rest. Gives the names of photos
 * that are no longer used.
 */
function take(change: Change, since: number): string[] {
  let gone: string[] | undefined;
  db.execSync("SAVEPOINT one_change");
  try {
    gone = apply(change);
  } catch (error) {
    console.error(error);
    db.execSync("ROLLBACK TO one_change");
  }
  db.execSync("RELEASE one_change");
  if (gone) forgetUnread(change.id);
  else {
    console.error("Couldn't read from the account", change.id);
    noteUnread(change.kind, change.id, since);
  }
  return gone ?? [];
}

/** Undefined for one that this version of the app can't read. */
function apply(change: Change): string[] | undefined {
  const { id, changedAt } = change;
  // A deleted visit stays deleted, whatever was done to it here since.
  const isFinal = change.kind === "visit" && change.body === null;
  const [mine] = db.getAllSync<{ changed_at: number }>(
    "SELECT changed_at FROM unsent WHERE id = ?",
    [id],
  );
  // Ours is later, and will replace the account's.
  if (mine && mine.changed_at > changedAt && !isFinal) return [];
  const gone = change.kind === "visit" ? applyVisit(change) : applyWant(change);
  if (gone && isFinal) db.runSync("DELETE FROM unsent WHERE id = ?", [id]);
  else if (gone) db.runSync("DELETE FROM unsent WHERE id = ? AND changed_at <= ?", [id, changedAt]);
  return gone;
}

function applyVisit({ id, changedAt, body }: Change): string[] | undefined {
  const visit = readVisit(id, body);
  if (visit === undefined) return undefined;
  const before = db
    .getAllSync<{ file: string }>("SELECT file FROM photos WHERE visit_id = ?", [id])
    .map(({ file }) => file);
  db.runSync("DELETE FROM visits WHERE id = ?", [id]);
  if (visit) {
    const placeId = placeFinder().findOrAdd(visit.place, changedAt);
    // The same as logging a visit: somewhere you've been is no longer somewhere to try.
    takeOffWants(placeId);
    insertRecord(visit, placeId, changedAt, unknownIn("visit", body as VisitBody));
    fetchPhotos(
      visit.photos.filter((name) => !before.includes(name) && !new File(photoUri(name)).exists),
    );
  }
  removeUnusedPlaces();
  return before.filter((name) => !visit?.photos.includes(name));
}

function applyWant({ id, changedAt, body }: Change): string[] | undefined {
  const want = readWant(body);
  if (want === undefined) return undefined;
  const old = readWantRows().find(({ key }) => key === id);
  if (old) db.runSync("DELETE FROM wants WHERE place_id = ?", [old.place_id]);
  if (want) {
    const known = placeFinder().find(want.place);
    const twin = readWantRows().find(({ place_id }) => place_id === known);
    const isVisited =
      known !== undefined &&
      db.getAllSync("SELECT id FROM visits WHERE place_id = ? LIMIT 1", [known]).length > 0;
    // Two phones can spell a place differently, which makes two keys. Both phones must keep the
    // same one, or each would delete the other's. The higher key has more details, if either has.
    if (isVisited || (twin && twin.key > id)) {
      // The account's list needs correcting too.
      noteChange("want", id, { after: changedAt });
    } else {
      if (twin) {
        takeOffWants(twin.place_id);
        // So that the place is added again with the spelling that the key was made from.
        removeUnusedPlaces();
      }
      db.runSync(
        `INSERT INTO wants (place_id, note, lists, created_at, changed_at, unknown)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          placeFinder().findOrAdd(want.place, changedAt),
          want.note ?? null,
          fromLists(want.lists),
          want.createdAt,
          changedAt,
          unknownIn("want", body as WantBody),
        ],
      );
    }
  }
  removeUnusedPlaces();
  return [];
}

const removeUnusedPlaces = () =>
  db.runSync(
    "DELETE FROM places WHERE id NOT IN (SELECT place_id FROM visits UNION SELECT place_id FROM wants)",
  );

/** Null for a deleted visit, and undefined for one that this version of the app can't read. */
function readVisit(id: string, body: unknown) {
  if (body === null) return null;
  if (!isRecord(body) || !isPlace(body.place)) return undefined;
  const visit: unknown = { ...body, id, placeId: body.place.id };
  return isVisit(visit) ? { ...visit, place: body.place } : undefined;
}

function readWant(body: unknown) {
  if (body === null) return null;
  if (!isRecord(body) || !isPlace(body.place)) return undefined;
  const want: unknown = { ...body, placeId: body.place.id };
  return isWant(want) ? { ...want, place: body.place } : undefined;
}

const photoPath = ({ file, visit_id }: { file: string; visit_id: string }) =>
  `/diary/visits/${visit_id}/photos/${file}`;

/** Refused for good, until the app is opened again. */
const refusedPhotos = new Set<string>();

async function sendPhotoFiles(check: () => void) {
  if (photosMustWait) return;
  const refused = new Set(
    readWaiting().flatMap((one) => (whyRefused(one.id, one.changed_at) ? [one.id] : [])),
  );
  for (const photo of photoJobs().filter(({ job }) => job === "send")) {
    // The account doesn't have its visit.
    if (refused.has(photo.visit_id) || refusedPhotos.has(photo.file)) continue;
    const file = new File(photoUri(photo.file));
    // Lost from this phone, so there is nothing to send.
    if (file.exists) {
      const response = await send("PUT", photoPath(photo), await file.bytes());
      const isFull = (await readFullAnswer(response)) !== undefined;
      check();
      // The others won't fit either.
      if (isFull) {
        photosMustWait = true;
        return noteRoomForPhotos(false);
      }
      if (response.ok) noteRoomForPhotos(true);
      if (response.status === 400 || response.status === 413) {
        refusedPhotos.add(photo.file);
        console.error("The account refused a photo", photo.file);
        continue;
      }
      // The account doesn't have the visit with this photo yet, as when it was logged a moment ago.
      // If the visit has lost the photo instead, the photo leaves this list with it.
      if (response.status === 404) continue;
      if (!response.ok) await failed();
    }
    finishJob(photo.file);
    refreshStatus();
  }
}

async function fetchPhotoFiles(check: () => void) {
  for (const photo of photoJobs().filter(({ job }) => job === "fetch")) {
    const response = await send("GET", photoPath(photo));
    check();
    // The phone that took it hasn't sent it yet. It is asked for again next time.
    if (response.status === 404) continue;
    if (!response.ok) await failed();
    const bytes = new Uint8Array(await response.arrayBuffer());
    check();
    // Deleted here while it was on its way.
    if (!photoJobs().some(({ file }) => file === photo.file)) continue;
    await writePhoto(photo.file, bytes);
    finishJob(photo.file);
    refreshStatus();
  }
}

/** Takes the diary off this phone and leaves it in the account. */
export async function signOutAndClear() {
  // Whatever is on its way finds that nobody is signed in, and stops. The diary goes without waiting
  // for the server, so that it can't be left behind for the next person, or take a new visit with it.
  const leaving = signOut();
  clearDiary();
  await leaving;
}

/** Deletes the account and the diary, there and here, for good. Says whether it did. */
export async function deleteEverything() {
  if (!(await deleteAccount())) return false;
  // The diary first: if that fails, the key is still here to ask with again.
  clearDiary();
  await forgetAccount();
  return true;
}

// From another phone, or from this one when the answer was lost.
whenAccountDeleted((personId) => {
  // A diary that was never in that account isn't what its owner deleted.
  if (accountHere()?.personId !== personId) return;
  clearDiary();
  Alert.alert("Your account was deleted", "Its diary has been erased from this phone too.");
});

/** Whether the diary here came from someone else's account, or from another one of theirs. */
export function hasDiaryOfAnother(personId: string) {
  const here = accountHere();
  if (!here || here.personId === personId) return false;
  const { visits, wants } = readRecords();
  return visits.length + wants.length > 0;
}

function clearDiary() {
  clearTimeout(timer);
  db.withTransactionSync(() => {
    for (const table of [
      "visits",
      "wants",
      "places",
      "unsent",
      "photo_jobs",
      "account_here",
      "unread",
    ]) {
      db.runSync(`DELETE FROM ${table}`);
    }
  });
  forgetWaiting();
  forgetRefused();
  forgetDraft();
  clearLeftoverPhotos();
  reloadPlaces();
}

/** Nothing would be lost if this phone were. */
export const isAllSaved = ({ unsent, photosToSend } = readStatus()) => unsent + photosToSend === 0;
