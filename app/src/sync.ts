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
  noteNotThere,
  noteReadAll,
  noteRoomForPhotos,
  noteTry,
  noteUnread,
  readWaiting,
  whyRefused,
  accountHere,
  fetchPhotos,
  finishJob,
  jobOf,
  type Kind,
  noteChange,
  photoJobs,
  photosToAskFor,
  readStatus,
  readWantRows,
  refreshStatus,
  setAccountHere,
  takeOffWants,
  wantKey,
  whenChanged,
} from "./outbox";
import { clearLeftoverPhotos, deletePhoto, photoFinder, photoUri, writePhoto } from "./photos";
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
      const key = readAccount()?.key;
      try {
        await goRound();
      } catch (error) {
        // Whoever signed in while that round was ending needs one of their own.
        if (!readAccount() || readAccount()?.key === key) throw error;
        again = true;
      }
    }
    failures = 0;
    noteTry();
    refreshStatus("quiet");
  } catch (error) {
    if (!readAccount()) return refreshStatus("quiet");
    // What's left stays in the outbox.
    noteTry();
    refreshStatus("behind", error instanceof NoSignal);
    later(retryAfter[Math.min(failures, retryAfter.length - 1)]!);
    failures += 1;
  }
}

/** Signed out, or in as someone else, while an answer was on its way. */
class SignedOut extends Error {}
class NoSignal extends Error {}

const ask = (...request: Parameters<typeof send>) =>
  send(...request).catch(() => {
    throw new NoSignal();
  });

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
  noteReadAll(false);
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
  const response = await ask("POST", "/diary/changes", { changes });
  check();
  const answer = await readAnswer(response);
  check();
  const full = readFull(response, answer);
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
    noteLateAgain(taken, answer);
  });
  refreshStatus();
}

const readAnswer = async (response: Response): Promise<unknown> =>
  response.status === 204 ? undefined : response.json().catch(() => undefined);

/** Says so if the account is full, and which changes it had no room for. The rest are saved. */
function readFull({ status }: Response, answer: unknown) {
  if (status !== 413 || !isRecord(answer) || answer.error !== "account_full") return undefined;
  return { refused: Array.isArray(answer.refused) ? (answer.refused as unknown[]) : [] };
}

/**
 * The account passes over a change when it has a later one. If this phone hasn't seen that one yet,
 * it is about to. If it has, the change here was made after it, by a clock that is behind. A place to
 * try that is added again is like that, because nothing here remembers when it was taken off.
 */
function noteLateAgain(changes: Change[], answer: unknown) {
  if (!isRecord(answer) || !Array.isArray(answer.late)) return;
  const seen = accountHere()?.seen ?? 0;
  for (const late of answer.late as unknown[]) {
    if (!isRecord(late)) continue;
    const mine = changes.find(({ id }) => id === late.id);
    if (!mine || !(Number(late.seq) <= seen)) continue;
    // Changed again while it was being sent, so it goes again anyway.
    if (readWaiting().some(({ id }) => id === mine.id)) continue;
    const changedAt = noteChange(mine.kind, mine.id, { after: Number(late.changedAt) });
    if (mine.kind === "visit") {
      db.runSync("UPDATE visits SET changed_at = ? WHERE id = ?", [changedAt, mine.id]);
    } else {
      const want = readWantRows().find(({ key }) => key === mine.id);
      if (!want) continue;
      db.runSync("UPDATE wants SET changed_at = ? WHERE place_id = ?", [changedAt, want.place_id]);
    }
  }
}

/** Asks who is signed in, which signs the phone out if nobody is, then gives up for now. */
async function failed(): Promise<never> {
  await call("GET", "/me").catch((error: unknown) => {
    if (!readAccount()) throw error;
  });
  throw new Error("The account didn't answer properly");
}

function readUnsent(): Change[] {
  const waiting = readWaiting();
  // Most times there is nothing, and reading a long diary takes a while.
  if (waiting.length === 0) return [];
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
  return waiting.map(({ id, kind, changed_at }) => ({
    id,
    kind,
    changedAt: changed_at,
    body: bodies.get(id) ?? null,
  }));
}

async function fetchChanges(check: () => void) {
  for (let more = true; more;) {
    const { personId, seen } = accountHere()!;
    const response = await ask("GET", `/diary/changes?since=${seen}`);
    check();
    if (!response.ok) await failed();
    const page = (await response.json()) as { changes: Change[]; next: number; more: boolean };
    check();
    const gone: string[] = [];
    places = undefined;
    // No photo comes or goes while a page is taken in.
    hasPhoto = photoFinder();
    db.withTransactionSync(() => {
      for (const change of page.changes) gone.push(...take(change, seen));
      if (page.changes.length > 0) removeUnusedPlaces();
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
  noteReadAll(true);
  refreshStatus();
}

/**
 * One look at the places here serves a whole page of changes, or a long diary would be read again
 * for each visit in it. Undefined once a place has gone, so that the next change looks again.
 */
let places: ReturnType<typeof placeFinder> | undefined;
const knownPlaces = () => (places ??= placeFinder());

/** Whether this phone has a photo. Made again for each page. */
let hasPhoto: ReturnType<typeof photoFinder>;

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
    // It may know a place that is no longer here.
    places = undefined;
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
  const [old] = db.getAllSync<{ place_id: string }>("SELECT place_id FROM visits WHERE id = ?", [
    id,
  ]);
  db.runSync("DELETE FROM visits WHERE id = ?", [id]);
  if (visit) {
    const placeId = knownPlaces().findOrAdd(visit.place, changedAt);
    // The same as logging a visit: somewhere you've been is no longer somewhere to try.
    takeOffWants(placeId);
    insertRecord(visit, placeId, changedAt, unknownIn("visit", body as VisitBody));
    fetchPhotos(visit.photos.filter((name) => !before.includes(name) && !hasPhoto(name)));
  }
  if (old) removeIfUnused(old.place_id);
  return before.filter((name) => !visit?.photos.includes(name));
}

function applyWant({ id, changedAt, body }: Change): string[] | undefined {
  const want = readWant(body);
  if (want === undefined) return undefined;
  const old = readWantRows().find(({ key }) => key === id);
  if (old) db.runSync("DELETE FROM wants WHERE place_id = ?", [old.place_id]);
  if (want) {
    const known = knownPlaces().find(want.place);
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
        removeIfUnused(twin.place_id);
      }
      db.runSync(
        `INSERT INTO wants (place_id, note, link, lists, created_at, changed_at, unknown)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          knownPlaces().findOrAdd(want.place, changedAt),
          want.note ?? null,
          want.link ?? null,
          fromLists(want.lists),
          want.createdAt,
          changedAt,
          unknownIn("want", body as WantBody),
        ],
      );
    }
  }
  if (old) removeIfUnused(old.place_id);
  return [];
}

function removeIfUnused(placeId: string) {
  const { changes } = db.runSync(
    `DELETE FROM places WHERE id = ?1 AND NOT EXISTS (SELECT 1 FROM visits WHERE place_id = ?1)
       AND NOT EXISTS (SELECT 1 FROM wants WHERE place_id = ?1)`,
    [placeId],
  );
  if (changes > 0) places = undefined;
}

/** Any that nothing uses, whatever left them. It looks at every place, so once for each page. */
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
    if (!file.exists) {
      // Lost from this phone. The account may have it, if it never got to say so. If not, nobody does.
      if (!(await fetchPhoto(photo, check))) leaveOutPhoto(photo);
    } else {
      const response = await ask("PUT", photoPath(photo), await file.bytes());
      const isFull = readFull(response, await readAnswer(response)) !== undefined;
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
  }
}

async function fetchPhotoFiles(check: () => void) {
  for (const photo of photosToAskFor()) {
    // The phone that took it hasn't sent it yet. It is asked for again another time.
    if (await fetchPhoto(photo, check)) finishJob(photo.file);
    else noteNotThere(photo.file);
  }
}

/** Says whether the account has it. */
async function fetchPhoto(photo: { file: string; visit_id: string }, check: () => void) {
  const response = await ask("GET", photoPath(photo));
  check();
  if (response.status === 404) return false;
  if (!response.ok) await failed();
  const bytes = new Uint8Array(await response.arrayBuffer());
  check();
  // It may have been deleted here while it was on its way.
  if (jobOf(photo.file)) await writePhoto(photo.file, bytes);
  return true;
}

/** Takes a photo that is gone out of its visit, so that no other phone waits for it. */
function leaveOutPhoto({ file, visit_id }: { file: string; visit_id: string }) {
  db.withTransactionSync(() => {
    db.runSync("DELETE FROM photos WHERE file = ?", [file]);
    db.runSync("UPDATE visits SET changed_at = ? WHERE id = ?", [
      noteChange("visit", visit_id),
      visit_id,
    ]);
  });
  again = true;
  reloadPlaces();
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
  noteReadAll(false);
  forgetDraft();
  clearLeftoverPhotos();
  reloadPlaces();
}

/** Nothing would be lost if this phone were. */
export const isAllSaved = ({ unsent, photosToSend } = readStatus()) => unsent + photosToSend === 0;
