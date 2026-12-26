import { useSyncExternalStore } from "react";
import { db } from "./db";
import { forgetSetting, readSetting, saveSetting } from "./settings";
import { version } from "./version";

// What this phone still has to tell the account, and which photos are still on their way. This file
// only keeps the lists. sync.ts does the sending.

export type Kind = "visit" | "want";

/** How saving to the account is going. */
export type Status = {
  /** `behind` means the last try failed, and another will follow. */
  state: "quiet" | "working" | "behind";
  /** Why it is behind: the phone couldn't reach the server, or the server or the app went wrong. */
  noSignal: boolean;
  /** This phone has read the account to its end, so nothing is missing without being counted. */
  hasReadAll: boolean;
  /** Visits and places to try that the account doesn't have yet. */
  unsent: number;
  photosToSend: number;
  /** Photos the account has, or will have, that aren't on this phone yet. */
  photosToFetch: ReadonlySet<string>;
  /** Photos that the account has been without for days, so they may never come. */
  photosMissing: ReadonlySet<string>;
  /** Set once something has waited for days, so that saving seems to have stopped. */
  stuck?: Stuck;
  /** What the account has no more room for. */
  full?: "visits" | "photos";
  /** How many the account has that this version of the app can't show. */
  unread: { visits: number; wants: number };
};
/** How many visits, or undefined when what waits isn't only new visits. */
type Stuck = { newVisits?: number };

/** A day or two without signal is normal, and nothing to worry anyone about. */
const day = 24 * 60 * 60 * 1000;
const tooLong = 3 * day;
/** Until the app has tried since it opened, what waits is most likely on its way. */
let hasTried = false;

type Refusal = "full" | "wrong";
/**
 * Changes that the account refused, and when each was made. They stay in the outbox, but aren't sent
 * again until there may be room, they change, or the app is opened again. An update may help too.
 */
const refused = new Map<string, { changedAt: number; why: Refusal }>();
let hasRoomForPhotos = true;

export const noteRefused = (id: string, changedAt: number, why: Refusal) =>
  refused.set(id, { changedAt, why });
export function whyRefused(id: string, changedAt: number) {
  const known = refused.get(id);
  return known?.changedAt === changedAt ? known.why : undefined;
}
export const noteRoomForPhotos = (hasRoom: boolean) => {
  hasRoomForPhotos = hasRoom;
};
/** For another account, which has its own room. */
export function forgetRefused() {
  refused.clear();
  hasRoomForPhotos = true;
}

function readFull(photosToSend: number): Status["full"] {
  const isFull = readWaiting().some((one) => whyRefused(one.id, one.changed_at) === "full");
  return isFull ? "visits" : photosToSend > 0 && !hasRoomForPhotos ? "photos" : undefined;
}

/** What the account doesn't have yet, oldest first. */
export const readWaiting = () =>
  db.getAllSync<{ id: string; kind: Kind; changed_at: number }>(
    "SELECT id, kind, changed_at FROM unsent ORDER BY changed_at",
  );

let hasReadAll = false;
/** Starts afresh with false, for someone else's account or after signing out. */
export const noteReadAll = (all: boolean) => {
  hasReadAll = all;
};

let status: Status = {
  state: "quiet",
  noSignal: false,
  hasReadAll: false,
  unsent: 0,
  photosToSend: 0,
  photosToFetch: new Set(),
  photosMissing: new Set(),
  unread: { visits: 0, wants: 0 },
};
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const readStatus = () => status;
export const useStatus = () => useSyncExternalStore(subscribe, readStatus);
/** Whether a photo is still on its way to this phone. */
export const useIsComing = (photo: string) =>
  useSyncExternalStore(subscribe, () => status.photosToFetch.has(photo));
/** Whether this phone has stopped waiting for a photo. */
export const useIsMissing = (photo: string) =>
  useSyncExternalStore(subscribe, () => status.photosMissing.has(photo));

export function refreshStatus(state = status.state, noSignal = status.noSignal) {
  const jobs = photoJobs();
  const toFetch = jobs.filter(({ job }) => job === "fetch");
  const { unsent, photosToSend } = waiting(jobs);
  const names = (some: PhotoToMove[]) => new Set(some.map(({ file }) => file));
  status = {
    state,
    noSignal,
    hasReadAll,
    unsent,
    photosToSend,
    photosToFetch: names(toFetch.filter((photo) => !isMissing(photo))),
    photosMissing: names(toFetch.filter(isMissing)),
    stuck: unsent + photosToSend > 0 ? readStuck(unsent) : undefined,
    full: readFull(photosToSend),
    unread: { visits: countUnread("visit"), wants: countUnread("want") },
  };
  for (const listener of listeners) listener();
}

const waiting = (jobs = photoJobs()) => ({
  unsent: db.getAllSync<{ count: number }>("SELECT count(*) AS count FROM unsent")[0]!.count,
  photosToSend: jobs.filter(({ job }) => job === "send").length,
});

/**
 * A photo has arrived, there or here. A long diary can have thousands waiting, so this takes the one
 * out of the status instead of reading all of them again after each.
 */
export function finishJob(file: string) {
  const job = jobOf(file);
  db.runSync("DELETE FROM photo_jobs WHERE file = ?", [file]);
  // Its visit went while it was on its way, and then it was no longer counted.
  if (!job) return;
  const { unsent } = status;
  const photosToSend = status.photosToSend - Number(job === "send");
  const others = (files: ReadonlySet<string>) => {
    if (!files.has(file)) return files;
    const left = new Set(files);
    left.delete(file);
    return left;
  };
  status = {
    ...status,
    photosToSend,
    photosToFetch: others(status.photosToFetch),
    photosMissing: others(status.photosMissing),
    stuck: unsent + photosToSend > 0 ? status.stuck : undefined,
    full: readFull(photosToSend),
  };
  for (const listener of listeners) listener();
}

/** Call it after each try, before the status. Remembers since when something has been waiting. */
export function noteTry() {
  hasTried = true;
  const { unsent, photosToSend } = waiting();
  if (unsent + photosToSend === 0) return forgetWaiting();
  const since = Number(readSetting("waiting-since"));
  // A time still to come means that the phone's clock was wrong.
  if (!since || since > Date.now()) saveSetting("waiting-since", String(Date.now()));
}

export const forgetWaiting = () => forgetSetting("waiting-since");

function readStuck(unsent: number): Stuck | undefined {
  const since = Number(readSetting("waiting-since"));
  if (!hasTried || !since || Date.now() - since <= tooLong) return undefined;
  // One that was changed after it was logged may be in the account already, as it was before.
  const { count } = db.getAllSync<{ count: number }>(
    `SELECT count(*) AS count FROM unsent JOIN visits ON visits.id = unsent.id
     WHERE abs(unsent.changed_at - unixepoch(visits.created_at) * 1000) < 5000`,
  )[0]!;
  return { newVisits: count > 0 && count === unsent ? count : undefined };
}

/** Runs after something was saved on this phone. */
let onChange = () => undefined as void;
export const whenChanged = (listener: () => void) => {
  onChange = listener;
};

/**
 * The same for the same place on any phone, so that two phones can't add it twice. The database
 * makes the same one for places saved before accounts, so its lower() is copied: only A to Z.
 */
export const wantKey = ({ name, overtureId }: { name: string; overtureId?: string }) =>
  overtureId
    ? `place:${overtureId}`
    : `name:${[...name.replace(/[A-Z]/g, (letter) => letter.toLowerCase())].slice(0, 200).join("")}`;

/**
 * Notes that something is new, changed or about to be deleted, and gives the time to save with it.
 * Always later than the change before, even if this phone's clock is slow.
 */
export function noteChange(kind: Kind, id: string, { after = 0 } = {}) {
  const [known] = db.getAllSync<{ at: number }>(
    `SELECT max(changed_at) AS at FROM
       (SELECT changed_at FROM unsent WHERE id = ?1
        UNION ALL SELECT changed_at FROM visits WHERE id = ?1)`,
    [id],
  );
  const changedAt = Math.max(Date.now(), (known?.at ?? 0) + 1, after + 1);
  db.runSync("INSERT OR REPLACE INTO unsent (id, kind, changed_at) VALUES (?, ?, ?)", [
    id,
    kind,
    changedAt,
  ]);
  onChange();
  return changedAt;
}

/** Somewhere you've been, or no longer want to go. */
export function takeOffWants(placeId: string) {
  const [want] = readWantRows(placeId);
  if (!want) return;
  noteChange("want", want.key, { after: want.changed_at });
  db.runSync("DELETE FROM wants WHERE place_id = ?", [placeId]);
}

/** All of them, or the one for a place. */
export const readWantRows = (placeId?: string) =>
  db
    .getAllSync<{ place_id: string; changed_at: number; name: string; overture_id: string | null }>(
      `SELECT wants.place_id, wants.changed_at, places.name, places.overture_id
       FROM wants JOIN places ON places.id = wants.place_id
       ${placeId === undefined ? "" : "WHERE wants.place_id = ?"}`,
      placeId === undefined ? [] : [placeId],
    )
    .map((row) => ({
      ...row,
      key: wantKey({ name: row.name, overtureId: row.overture_id ?? undefined }),
    }));

type PhotoJob = "send" | "fetch";
type PhotoToMove = {
  file: string;
  visit_id: string;
  job: PhotoJob;
  missing_since: number | null;
  asked_at: number | null;
};

export const sendPhotos = (files: string[]) => addJobs(files, "send");
export const fetchPhotos = (files: string[]) => addJobs(files, "fetch");

function addJobs(files: string[], job: PhotoJob) {
  for (const file of files) {
    db.runSync("INSERT OR REPLACE INTO photo_jobs (file, job) VALUES (?, ?)", [file, job]);
  }
}

/** Photos still to send or fetch, those of the latest visits first. */
export const photoJobs = () =>
  db.getAllSync<PhotoToMove>(
    `SELECT photo_jobs.*, photos.visit_id
     FROM photo_jobs JOIN photos ON photos.file = photo_jobs.file
     JOIN visits ON visits.id = photos.visit_id
     ORDER BY visits.visited_on DESC, photos.position`,
  );

/** The phone that took it hasn't sent it for days. It may be lost, and the photo with it. */
const isMissing = ({ missing_since }: PhotoToMove) =>
  missing_since !== null && Date.now() - missing_since > tooLong;

/** One that may never come is asked for only once a day. */
export const photosToAskFor = () =>
  photoJobs().filter(
    (photo) =>
      photo.job === "fetch" &&
      !(isMissing(photo) && Math.abs(Date.now() - (photo.asked_at ?? 0)) < day),
  );

/** The account doesn't have this photo yet. */
export const noteNotThere = (file: string) =>
  db.runSync(
    // A time still to come means that the phone's clock was wrong.
    `UPDATE photo_jobs SET asked_at = ?1,
       missing_since = CASE WHEN missing_since <= ?1 THEN missing_since ELSE ?1 END
     WHERE file = ?2`,
    [Date.now(), file],
  );

/** What is still to be done with a photo, if anything is and its visit is still here. */
export const jobOf = (file: string) =>
  db.getAllSync<{ job: PhotoJob }>(
    `SELECT photo_jobs.job FROM photo_jobs JOIN photos ON photos.file = photo_jobs.file
     WHERE photo_jobs.file = ?`,
    [file],
  )[0]?.job;

type AccountHere = { personId: string; seen: number };

/** Whose diary this phone holds, and how much of the account it has seen. */
export const accountHere = (): AccountHere | undefined =>
  db.getAllSync<AccountHere>("SELECT person_id AS personId, seen FROM account_here")[0];

export const setAccountHere = ({ personId, seen }: AccountHere) =>
  db.runSync("INSERT OR REPLACE INTO account_here (id, person_id, seen) VALUES (1, ?, ?)", [
    personId,
    seen,
  ]);

const countUnread = (kind: Kind) =>
  db.getAllSync<{ count: number }>("SELECT count(*) AS count FROM unread WHERE kind = ?", [
    kind,
  ])[0]!.count;

/** `since` is how much of the account this phone had seen just before the page it was on. */
export const noteUnread = (kind: Kind, id: string, since: number) =>
  db.runSync("INSERT OR REPLACE INTO unread (id, kind, since, version) VALUES (?, ?, ?, ?)", [
    id,
    kind,
    since,
    version() ?? "",
  ]);
export const forgetUnread = (id: string) => db.runSync("DELETE FROM unread WHERE id = ?", [id]);

/**
 * Another version of the app may read what the last one couldn't, so this goes back to just before
 * the first of those. Each version does it once, or it would ask for the same at every sync.
 */
export function askAgainAfterUpdate() {
  const here = accountHere();
  const mine = version() ?? "";
  const [first] = db.getAllSync<{ since: number | null }>(
    "SELECT min(since) AS since FROM unread WHERE version <> ?",
    [mine],
  );
  const since = first?.since ?? undefined;
  if (!here || since === undefined) return;
  db.withTransactionSync(() => {
    db.runSync("UPDATE unread SET version = ?", [mine]);
    setAccountHere({ ...here, seen: Math.min(here.seen, since) });
  });
}
