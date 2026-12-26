import { modelName } from "expo-device";
import { Directory, File, Paths } from "expo-file-system";
import * as SecureStore from "expo-secure-store";
import { useSyncExternalStore } from "react";
import { deletePhoto, preparePhoto } from "./photos";
import { isListOf, isRecord } from "./records";
import { serverAddress } from "./server";
import { askFor, type Provider } from "./sign-in";
import { noticeTooOld, saysVersion } from "./version";

/** Such as iPhone 17, never the name someone gave their phone. Read once, as the app opens. */
const thisModel = modelName;

export type Profile = {
  id: string;
  name: string | null;
  /** Changes when the photo does. */
  photo: string | null;
  signIns: Provider[];
  /** We stopped this person from sharing, for now or for good. Their diary still works. */
  suspended?: "suspended" | "banned" | null;
  /** Why the photo doesn't show in public lists yet. */
  photoWaits?: PhotosWait | null;
  /** Set while a check keeps the photo from others. Missing from an answer kept by an older app. */
  photoHidden?: HiddenPhoto | null;
  /**
   * The rules this person still has to accept, and whether they are making their account now. Null
   * once they have, and missing from an answer kept by an older app.
   */
  rules?: { version: string; isNew: boolean } | null;
};
/** Until when, in whole seconds since 1970, or until we have looked at a report. */
export type PhotosWait = { why: "new"; until: number } | { why: "reported" };
/**
 * A photo that others can't see. It still waits for its check, couldn't be read, or was flagged. Then
 * its author may have asked us to look again.
 */
export type HiddenPhoto = { id: string; why: "waiting" | "failed" | "flagged"; asked: boolean };
type Account = { key: string; profile: Profile };

/** Why something about the account didn't work, in words for the person. */
export class AccountProblem extends Error {
  constructor(
    message: string,
    /** The server's own name for it, for a screen that shows some of them differently. */
    readonly reason?: string,
  ) {
    super(message);
  }
}

// The key opens the whole diary, so it lives in the phone's keychain, not in our database.
const slot = "account";
const keychain = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK };

let account = load();
const listeners = new Set<() => void>();

function load(): Account | undefined {
  try {
    const saved = SecureStore.getItem(slot);
    const found: unknown = saved ? JSON.parse(saved) : undefined;
    return isAccount(found) ? found : undefined;
  } catch (error) {
    console.error(error);
    return undefined;
  }
}

function isText(value: unknown): value is string {
  return typeof value === "string";
}

/** Anything else counts as signed out. It outlives the app, so installing again wouldn't mend it. */
function isAccount(value: unknown): value is Account {
  if (!isRecord(value) || !value.key || !isText(value.key) || !isRecord(value.profile))
    return false;
  const { id, name, photo, signIns } = value.profile;
  return (
    isText(id) &&
    id !== "" &&
    (name === null || isText(name)) &&
    (photo === null || isText(photo)) &&
    isListOf(signIns, isText)
  );
}

async function keep(next: Account | undefined) {
  const switchOver = () => {
    account = next;
    for (const listener of listeners) listener();
  };
  if (next) {
    await SecureStore.setItemAsync(slot, JSON.stringify(next), keychain);
    switchOver();
  } else {
    // At once, so that nothing more is done for someone who is leaving.
    switchOver();
    await SecureStore.deleteItemAsync(slot);
  }
}

export const readAccount = () => account;

export const whenAccountChanges = (listener: () => void) => void listeners.add(listener);

export function useProfile() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => account?.profile,
  );
}

/** Erases the diary, if it is that account's. sync.ts looks after the diary, so it does this. */
let onDeleted = (_personId: string) => undefined as void;
/** Runs only when the server is certain that the account was deleted. */
export const whenAccountDeleted = (listener: (personId: string) => void) => {
  onDeleted = listener;
};

/** From the last sign-in, for someone who then refuses the rules. Never kept on the phone. */
let freshAppleCode: string | undefined;

/**
 * Signs in or makes an account. Gives nothing if the person changed their mind. `mayOpen` can still
 * say no, once it's known whose account it is.
 */
export async function signIn(provider: Provider, mayOpen?: (personId: string) => Promise<boolean>) {
  const proof = await askFor(provider, await newCode());
  if (!proof) return undefined;
  const { name, token, appleCode } = proof;
  freshAppleCode = appleCode;
  const next = (await call("POST", "/sign-in", { provider, token })) as Account;
  if (mayOpen && !(await mayOpen(next.profile.id))) {
    void send("POST", "/sign-out", undefined, next.key).catch((error: unknown) =>
      console.error(error),
    );
    return undefined;
  }
  await keep(next);
  await fetchPhoto();
  return { isNew: next.profile.name === null, name };
}

export const saveName = (name: string) => update("PATCH", "/me", { name });

/** Accepts the rules, and says that this person is 13 or over. */
export const acceptRules = (version: string) => update("POST", "/me/rules", { version });

/**
 * Someone who is making an account says no. The server deletes what it has of them, and the diary
 * stays on this phone. They are signed out even if the server can't be reached.
 */
export async function refuseRules() {
  try {
    await call("POST", "/me/refuse-rules", { appleCode: freshAppleCode });
  } catch (error) {
    console.error(error);
    return signOut();
  }
  await forgetAccount();
}

export async function savePhoto(original: string) {
  const small = await preparePhoto(original, 512);
  try {
    const bytes = await new File(small).bytes();
    await update("PUT", "/me/photo", bytes);
    writePhoto(bytes);
  } finally {
    deletePhoto(small);
  }
}

/** Puts a photo that was hidden on our list to look at again. The message about it goes by itself. */
export async function askToLookAgain(photoId: string) {
  try {
    await call("PUT", `/photo-checks/${encodeURIComponent(photoId)}/asked`);
  } catch (error) {
    // The message names the photo, so we can find it without this.
    if (!(error instanceof AccountProblem)) console.error(error);
    return;
  }
  await refreshAccount();
}

export async function removePhoto() {
  await update("DELETE", "/me/photo");
  clearPhoto();
}

export async function signOut() {
  // The phone must be able to sign out without signal. Its key stops working after a year unused.
  const told = call("POST", "/sign-out").catch((error: unknown) => console.error(error));
  await forgetAccount();
  await told;
}

/** Deletes the account on the server. Says whether it did: someone can still change their mind. */
export async function deleteAccount() {
  const provider = confirmsWith(account?.profile);
  const code = await newCode();
  let proof;
  try {
    proof = await askFor(provider, code);
  } catch (error) {
    console.error(error);
    throw new AccountProblem(
      `${provider === "apple" ? "Apple" : "Google"} couldn’t confirm it’s you. Please try again. If it keeps happening, write to us from Contact us in Settings.`,
    );
  }
  if (!proof) return false;
  const { token, appleCode } = proof;
  try {
    await call("POST", "/me/delete", { provider, token, appleCode });
  } catch (error) {
    // An earlier try worked, and its answer was lost.
    if (!(error instanceof AccountProblem && error.reason === accountDeleted)) throw error;
  }
  return true;
}

/** Who confirms that it's really them. Apple also needs asking to take the app off an account. */
export const confirmsWith = (profile?: Profile): Provider =>
  profile?.signIns.includes("apple") ? "apple" : "google";

/** Somewhere this account is signed in. The model is empty until its app has said it. */
export type Device = { id: string; model: string | null; lastUsedAt: number; isThis: boolean };

export async function readDevices() {
  const { devices } = (await call("GET", "/me/devices")) as { devices: Device[] };
  return devices;
}

/** It keeps the diary that is on it, as when the server signs this one out. */
export const signOutDevice = (id: string) => call("DELETE", `/me/devices/${id}`);

/** Every device but this one. They keep their diaries too. */
export const signOutOthers = () => call("POST", "/sign-out/others");

/** Leaves nothing of the account on this phone. Nobody is signed in from the moment it's called. */
export async function forgetAccount() {
  const left = keep(undefined);
  clearPhoto();
  await left;
}

/** Picks up what changed on another phone, and says whether it could. Without signal, what's here stays. */
export async function refreshAccount() {
  if (!account) return false;
  try {
    await update("GET", "/me");
    await fetchPhoto();
    return true;
  } catch (error) {
    if (!(error instanceof AccountProblem)) console.error(error);
    return false;
  }
}

const folder = () => new Directory(Paths.document, "profile");
const photoFile = () =>
  account?.profile.photo ? new File(folder(), `${account.profile.photo}.jpg`) : undefined;

/** Where the photo of the person is on this phone, if it's here. */
export function profilePhotoUri() {
  const file = photoFile();
  return file?.exists ? file.uri : undefined;
}

function clearPhoto() {
  if (folder().exists) folder().delete();
}

function writePhoto(bytes: Uint8Array) {
  const file = photoFile();
  if (!file) return;
  clearPhoto();
  folder().create({ intermediates: true, idempotent: true });
  file.write(bytes);
  // A new object, because screens only draw again when the profile isn't the one they had.
  if (account) account = { ...account, profile: { ...account.profile } };
  for (const listener of listeners) listener();
}

async function fetchPhoto() {
  const file = photoFile();
  if (!file) return clearPhoto();
  if (file.exists) return;
  try {
    const response = await send("GET", "/me/photo");
    if (response.ok) writePhoto(new Uint8Array(await response.arrayBuffer()));
  } catch (error) {
    // The first letter of the name stands in for it until next time.
    console.error(error);
  }
}

async function update(method: string, path: string, body?: object) {
  const key = account?.key;
  const profile = (await call(method, path, body)) as Profile;
  // Signed out, or in as someone else, while the answer was on its way.
  if (key && account?.key === key) await keep({ key, profile });
}

async function newCode() {
  const { code } = (await call("POST", "/sign-in/code")) as { code: string };
  return code;
}

/** Why the server signed this phone out. Without this, someone only signed it out from elsewhere. */
const accountDeleted = "account_deleted";

const words: Record<string, string> = {
  too_old: "This version is too old. Update TasteDiary, then try again.",
  already_has_one: "Your account already has one of those connected.",
  not_verified: "That sign-in couldn’t be checked. Please try again.",
  not_yours:
    "That isn’t the one this account uses to sign in. Choose the same one, then try again.",
  too_many_tries: "That was a lot of tries. Wait a minute, then try again.",
  banned:
    "This sign-in is banned from TasteDiary. If you think it’s a mistake, write to us from Settings.",
  suspended: "Your account can’t share at the moment. Your profile says why.",
  too_many_reports:
    "You’ve sent a lot of reports today. Try again tomorrow, or write to us from Settings.",
  nothing_there: "This couldn’t be reported. You can still write to us from Settings.",
  too_large: "That photo is too large. Try another.",
  not_a_photo: "That photo couldn’t be read. Try another.",
  list_full: "This list is full. It has room for ten people.",
  too_many_lists: "You have as many lists as TasteDiary can hold. Delete or leave one first.",
  too_many_links:
    "This list has 20 invitations that nobody has used yet. They run out after 14 days, or you can stop them now.",
  too_many_comments: "There’s no more room for comments here.",
  list_private: "Only you can see this list. Let people in before you invite them.",
  no_list: "You can’t open this list. It was deleted or made private, or you’re no longer in it.",
  no_invitation: "This invitation doesn’t work any more. Ask for a new one.",
  no_entry: "This isn’t in the list any more.",
  rules_first: "Accept the Terms and Conditions to do this in public, then try again.",
  rules_changed: "The Terms and Conditions have just changed. Read them again, then accept them.",
  no_comment: "This comment isn’t there any more.",
};

export async function call(method: string, path: string, body?: object): Promise<unknown> {
  const asked = account?.key;
  let response: Response;
  try {
    response = await send(method, path, body);
  } catch {
    throw new AccountProblem("There’s no connection. Try again when you have signal.");
  }
  if (response.status === 204) return undefined;
  const answer: unknown = await response.json().catch(() => undefined);
  if (response.ok && answer) return answer;
  const { error, why } = (answer ?? {}) as { error?: string; why?: string };
  if (error === "signed_out") {
    // Nothing less certain than this may ever erase a diary.
    const isDeleted = response.status === 401 && why === accountDeleted;
    // A late answer mustn't sign out whoever has signed in since.
    if (account?.key === asked) {
      // Before the key goes, so that if erasing fails, asking again can finish it.
      if (account && isDeleted) onDeleted(account.profile.id);
      clearPhoto();
      await keep(undefined);
    }
    if (isDeleted) throw new AccountProblem("Your account was deleted.", accountDeleted);
    throw new AccountProblem("You’ve been signed out. Sign in again to carry on.");
  }
  // So that their profile says so too.
  if (error === "suspended") void refreshAccount();
  throw new AccountProblem(
    words[error ?? ""] ?? "Something went wrong on our side. Please try again in a little while.",
    error,
  );
}

export async function send(method: string, path: string, body?: object, key = account?.key) {
  const bytes = body instanceof Uint8Array;
  const stop = new AbortController();
  // The server deletes every photo before it answers.
  const isLong = bytes || path === "/me/delete";
  const timer = setTimeout(() => stop.abort(), isLong ? 90_000 : 20_000);
  try {
    const response = await fetch(`${serverAddress}${path}`, {
      method,
      signal: stop.signal,
      headers: {
        ...saysVersion(),
        // From then on, the server insists on it before it deletes the account.
        "Can-Prove": "yes",
        // Older versions don't say this, so the server lets them do without. See docs/old-versions.md.
        "Can-Accept-Rules": "yes",
        // For the list of devices in Settings.
        ...(thisModel && { "Device-Model": thisModel }),
        ...(key && { Authorization: `Bearer ${key}` }),
        ...(body && { "Content-Type": bytes ? "image/jpeg" : "application/json" }),
      },
      ...(body && { body: bytes ? (body as Uint8Array<ArrayBuffer>) : JSON.stringify(body) }),
    });
    noticeTooOld(response);
    return response;
  } finally {
    clearTimeout(timer);
  }
}
