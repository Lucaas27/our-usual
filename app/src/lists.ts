import { randomUUID } from "expo-crypto";
import { useSyncExternalStore } from "react";
import {
  AccountProblem,
  call,
  type HiddenPhoto,
  type PhotosWait,
  readAccount,
  whenAccountChanges,
} from "./account";
import { db } from "./db";
import { isListOf, isPlace, isRecord, isVisit, type SavedPlace, type SavedVisit } from "./records";
import type { Kind } from "./places";
import { serverAddress } from "./server";
import type { Town } from "./towns";

// Lists live on the server, which decides who sees what. This file asks for them, and keeps the last
// answer so that they can be read without signal. Changing one needs signal, except for which lists
// a visit is in: that is part of the visit, and travels with it.

export type Audience = "me" | "people" | "public";
export type Member = {
  id: string;
  /** Someone who hasn't chosen a name yet is "Someone". */
  name: string;
  /** Changes when the photo does. */
  photo: string | null;
  /** False for someone who was asked and hasn't answered. Only the owner sees them. */
  joined: boolean;
};
export type SharedList = {
  id: string;
  name: string;
  audience: Audience;
  ownerId: string;
  /** How much the others added since this person last looked. */
  news: number;
  /** Links to a list of their own that nobody has used. Missing from an answer kept by an older app. */
  links?: number;
  people: Member[];
  /**
   * In a public list that is someone else's: whether everyone may see what this person put in it.
   * Null until they answer, which hides it. Missing from an answer kept by an older app.
   */
  shown?: boolean | null;
};
/** An answer kept by an older app has no audience. */
export type Invitation = { id: string; name: string; from: string; audience?: Audience };
type Lists = { lists: SharedList[]; invitations: Invitation[] };

export const reactions = { yum: "😋", fire: "🔥", laugh: "😂", eyes: "👀" } as const;
export type Reaction = keyof typeof reactions;

/** Something in a list, as its author shares it. It never has a price or who was there. */
export type SharedEntry = {
  id: string;
  personId: string;
  /** In whole seconds since 1970, like every time here. Zero for someone outside a public list. */
  addedAt: number;
  place: Omit<SavedPlace, "id" | "createdAt">;
  /**
   * Missing for a place to try. Its note is there only if its author shares it. For someone outside a
   * public list, `visitedOn` is only the month, such as 2026-12.
   */
  visit?: Pick<SavedVisit, "visitedOn" | "score" | "wouldGoBack" | "dishes" | "photos" | "note">;
  /** In a visit of one's own: why people outside the list don't see its photos yet. */
  photosWait?: PhotosWait;
  /** In a visit of one's own: the photos that a check keeps from others, by their names. */
  hiddenPhotos?: (HiddenPhoto & { photo: string })[];
  comments: { id: string; personId: string; words: string; at: number }[];
  reactions: { personId: string; reaction: Reaction; at: number }[];
  /** Who said "Interested" about a place to try. Missing from an answer kept by an older app. */
  interested?: string[];
};
export type ListContent = {
  entries: SharedEntry[];
  /**
   * People who aren't in the list, but said something while it was public. Missing from an answer
   * kept by an older app.
   */
  guests?: Member[];
  /** When the server answered. Give it to `markSeen`. */
  asOf: number;
};

const nothing: Lists = { lists: [], invitations: [] };
let known = new Map<string, unknown>();
let owner = readAccount()?.profile.id;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

// Someone else's lists must never be left for the next person.
whenAccountChanges(() => {
  const now = readAccount()?.profile.id;
  if (now === owner) return;
  owner = now;
  known = new Map();
  db.runSync("DELETE FROM answers");
  for (const listener of listeners) listener();
});

/** The last answer from this address. The same object until there is a new one. */
function recall<T>(path: string): T | undefined {
  if (!known.has(path)) {
    const [row] = db.getAllSync<{ body: string }>("SELECT body FROM answers WHERE path = ?", [
      path,
    ]);
    known.set(path, row && JSON.parse(row.body));
  }
  return known.get(path) as T | undefined;
}

function keep(path: string, answer: unknown) {
  known.set(path, answer);
  db.runSync("INSERT OR REPLACE INTO answers (path, body) VALUES (?, ?)", [
    path,
    JSON.stringify(answer),
  ]);
  for (const listener of listeners) listener();
}

function forget(path: string) {
  known.delete(path);
  db.runSync("DELETE FROM answers WHERE path = ?", [path]);
}

/** Asks as whoever is signed in now, and gives up if that changes before the answer comes. */
export async function ask(method: string, path: string, body?: object) {
  const key = readAccount()?.key;
  if (!key) throw new AccountProblem("Sign in to share lists.");
  const answer = await call(method, path, body);
  if (readAccount()?.key !== key) throw new AccountProblem("You’ve been signed out.");
  return answer;
}

const contentPath = (listId: string) => `/lists/${listId}/entries`;

export const readLists = () => recall<Lists>("/lists") ?? nothing;
export const useLists = () => useSyncExternalStore(subscribe, readLists);

export async function refreshLists() {
  const answer = listsFrom(await ask("GET", "/lists"));
  // One that was deleted, or that this person was taken out of, goes from the phone too.
  for (const { id } of readLists().lists) {
    if (!answer.lists.some((list) => list.id === id)) forget(contentPath(id));
  }
  // The server no longer gives its owner what the others put in one that is now "Only me".
  for (const { id, audience, ownerId } of answer.lists) {
    const content = audience === "me" ? readListContent(id) : undefined;
    const entries = content?.entries.filter(({ personId }) => personId === ownerId);
    if (content && entries && entries.length < content.entries.length) {
      keep(contentPath(id), { ...content, entries } satisfies ListContent);
    }
  }
  keep("/lists", answer);
}

/** Takes someone who was blocked out of what this phone keeps, as the server did with its own. */
export function hidePerson(personId: string) {
  const { lists, invitations } = readLists();
  const isOther = (one: { personId: string }) => one.personId !== personId;
  const others = (people: Member[]) => people.filter(({ id }) => id !== personId);
  const left = lists.filter(({ ownerId }) => ownerId !== personId);
  for (const { id, ownerId } of lists) {
    const content = readListContent(id);
    if (ownerId === personId) forget(contentPath(id));
    else if (content) {
      keep(contentPath(id), {
        ...content,
        entries: content.entries.filter(isOther).map((entry) => ({
          ...entry,
          comments: entry.comments.filter(isOther),
          reactions: entry.reactions.filter(isOther),
          interested: entry.interested?.filter((one) => one !== personId),
        })),
        guests: content.guests && others(content.guests),
      } satisfies ListContent);
    }
  }
  keep("/lists", {
    lists: left.map((list) => ({ ...list, people: others(list.people) })),
    invitations,
  } satisfies Lists);
}

/** Makes a list, or changes one. Ask `newListId` once for each new list, so that a second try after a lost answer doesn't make two. */
export async function saveList(list: { id: string; name: string; audience: Audience }) {
  await ask("PUT", `/lists/${list.id}`, { name: list.name, audience: list.audience });
  await refreshLists();
}
export const newListId = () => randomUUID();

/** In someone else's public list, lets everyone see what this person put in it, or hides it. */
export async function showMine(listId: string, shown: boolean) {
  await ask("PUT", `/lists/${listId}/shown`, { shown });
  await refreshLists();
}

export async function deleteList(listId: string) {
  await ask("DELETE", `/lists/${listId}`);
  await refreshLists();
}

/** A link that lets one person in, once, within 14 days. */
export async function makeLink(listId: string) {
  const { code } = (await ask("POST", `/lists/${listId}/links`)) as { code: string };
  // After a #, so that apps that fetch a link to show a preview never send us the code.
  return `${serverAddress}/join#${code}`;
}

/** Stops every link to the list that nobody has used. */
export async function stopLinks(listId: string) {
  await ask("DELETE", `/lists/${listId}/links`);
  await refreshLists();
}

/** People from the other lists this person can open, who can be asked without a link. */
export function peopleYouKnow(listId: string, { lists }: Pick<Lists, "lists"> = readLists()) {
  const me = readAccount()?.profile.id;
  const here = lists.find(({ id }) => id === listId)?.people ?? [];
  const others = new Map<string, Member>();
  for (const { people } of lists) {
    for (const person of people) {
      const isHere = here.some(({ id }) => id === person.id);
      if (person.joined && person.id !== me && !isHere) others.set(person.id, person);
    }
  }
  return [...others.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export async function askToJoin(listId: string, personId: string) {
  await ask("PUT", `/lists/${listId}/people/${personId}`);
  await refreshLists();
}

/** Removes someone, or leaves the list, or says no to an invitation. */
export async function takeOut(listId: string, personId: string) {
  await ask("DELETE", `/lists/${listId}/people/${personId}`);
  await refreshLists();
}

/**
 * Says yes to being asked. `shown` is whether this person was told that the list is public, and that
 * everyone would see them in it. Without that, they are asked afterwards.
 */
export async function acceptInvitation(listId: string, shown: boolean) {
  await ask("POST", `/lists/${listId}/join`, { shown });
  await refreshLists();
}

/** Who a link is from. Works before signing in. */
export async function lookAtLink(code: string) {
  // In the body, as everything private is. See server.ts.
  const answer = await call("POST", "/invitations/look", { code });
  const { name, from, audience } = answer as {
    name: string;
    audience?: Audience;
    from: string | null;
  };
  return { name, from: from ?? "Someone", isPublic: audience === "public" };
}

/** Uses a link, and gives the ID of the list it opened. `shown` is as in `acceptInvitation`. */
export async function joinByLink(code: string, shown: boolean) {
  const { id } = (await ask("POST", "/invitations/join", { code, shown })) as { id: string };
  await refreshLists();
  return id;
}

/** What is in a list, as this phone last heard. Undefined if it never has. */
export const readListContent = (listId: string) => recall<ListContent>(contentPath(listId));
export const useListContent = (listId: string) =>
  useSyncExternalStore(subscribe, () => readListContent(listId));

export async function refreshListContent(listId: string) {
  const entries: SharedEntry[] = [];
  let guests: Member[] = [];
  let asOf: number | undefined;
  for (let after = ""; ;) {
    const page = (await ask("GET", `${contentPath(listId)}${after}`)) as {
      entries: RawEntry[];
      guests?: RawGuest[];
      more: boolean;
      asOf: number;
    };
    // The first page's time, because something could be added while the others are on their way.
    asOf ??= page.asOf;
    entries.push(...page.entries.flatMap((entry) => entryFrom(entry) ?? []));
    // Each page names them all.
    guests = guestsFrom(page.guests);
    const last = page.entries.at(-1);
    if (!page.more || !last) break;
    after = `?person=${encodeURIComponent(last.personId)}&after=${encodeURIComponent(last.id)}`;
  }
  keep(contentPath(listId), { entries, guests, asOf });
}

/** Says that this person has seen everything up to then. */
export async function markSeen(listId: string, asOf: number) {
  await ask("PUT", `/lists/${listId}/seen`, { at: asOf });
  await refreshLists();
}

type EntryAt = { listId: string; personId: string; id: string };
/** Whether whoever speaks is only looking at a public list. Its screen then asks again by itself. */
type Speaking = { isPublic?: boolean };
const hearAgain = async (listId: string, { isPublic }: Speaking) => {
  if (!isPublic) await refreshListContent(listId);
};
const entryPath = ({ listId, personId, id }: EntryAt) =>
  `/lists/${listId}/people/${personId}/entries/${encodeURIComponent(id)}`;

/** The list's owner takes something out. It stays in its author's diary. */
export async function takeOutEntry(entry: EntryAt) {
  await ask("DELETE", entryPath(entry));
  await refreshListContent(entry.listId);
}

/** Give the same `commentId` when trying again, so that it isn't said twice. */
export async function comment(entry: EntryAt, commentId: string, words: string, as: Speaking = {}) {
  await ask("PUT", `${entryPath(entry)}/comments/${commentId}`, { words });
  await hearAgain(entry.listId, as);
}
export const newCommentId = () => randomUUID();

export async function deleteComment(listId: string, commentId: string, as: Speaking = {}) {
  await ask("DELETE", `/lists/${listId}/comments/${commentId}`);
  await hearAgain(listId, as);
}

export async function react(entry: EntryAt, reaction: Reaction, isOn: boolean, as: Speaking = {}) {
  await ask(isOn ? "PUT" : "DELETE", `${entryPath(entry)}/reactions/${reaction}`);
  await hearAgain(entry.listId, as);
}

/**
 * Says that this person would go to a place, or takes it back. Several people may have put it in the
 * list: it is said about one of those, and taken back from every one it was said about.
 */
export async function sayInterested(listId: string, entries: SharedEntry[], isOn: boolean) {
  for (const { personId, id } of entries) {
    await ask(isOn ? "PUT" : "DELETE", `${entryPath({ listId, personId, id })}/interested`);
  }
  await refreshListContent(listId);
}

/** For an `Image`. The server gives a photo only to someone who may see it, so it needs the key. */
const fromServer = (path: string) => ({
  uri: `${serverAddress}${path}`,
  headers: { Authorization: `Bearer ${readAccount()?.key ?? ""}` },
});
/** `publicList` is for someone looking at a list they aren't in, or for a face from outside it. */
export const facePhoto = ({ id, photo }: Pick<Member, "id" | "photo">, publicList?: string) =>
  photo
    ? fromServer(`${publicList ? publicPath(publicList) : ""}/people/${id}/photo?v=${photo}`)
    : undefined;
export const entryPhoto = ({ listId, personId, id }: EntryAt, photo: string, isPublic = false) =>
  fromServer(
    `${isPublic ? publicPath(listId) : `/lists/${listId}`}/people/${personId}/visits/${id}/photos/${photo}`,
  );

const publicPath = (listId: string) => `/public/lists/${encodeURIComponent(listId)}`;

/** A public list, as someone browsing sees it. */
export type FoundList = {
  id: string;
  name: string;
  ownerId: string;
  owner: string;
  /** How many of its places are in the town. */
  places: number;
  photos: { personId: string; id: string; photo: string }[];
};

/**
 * Public lists with places in a town. Unlike a person's own lists, these are never kept on the
 * phone, so one that was made private is gone at once.
 */
export async function findPublicLists(town: Town, kind?: Kind) {
  const { latitude, longitude, km } = town;
  const near = { latitude, longitude, km };
  const { lists, more } = (await ask("POST", "/public/lists/search", { ...near, kind })) as {
    lists: RawFound[];
    more: boolean;
  };
  return { lists: lists.map(withOwner), more };
}
type RawFound = Omit<FoundList, "owner"> & { owner: string | null };
const withOwner = (list: RawFound): FoundList => ({ ...list, owner: list.owner ?? "Someone" });

const isDish = (dish: unknown): dish is { name: string; people: number } =>
  isRecord(dish) &&
  typeof dish.name === "string" &&
  dish.name.trim() !== "" &&
  dish.name.length <= 100 &&
  typeof dish.people === "number";

/** What others had at a real place, from the public lists it is in. Never says who. */
export async function findDishes(overtureId: string) {
  const answer = await ask("POST", "/public/dishes", { place: overtureId });
  return isRecord(answer) && Array.isArray(answer.dishes) ? answer.dishes.filter(isDish) : [];
}

const isMonth = (value: unknown): value is string =>
  typeof value === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);

/** Someone with the public lists where they show themselves. Undefined if there are none. */
export async function readPublicPerson(personId: string) {
  try {
    const { id, name, photo, joinedIn, lists } = (await ask(
      "GET",
      `/public/people/${encodeURIComponent(personId)}`,
    )) as {
      id: string;
      name: string | null;
      photo: string | null;
      joinedIn?: unknown;
      lists: RawFound[];
    };
    const person: Member = { id, name: name ?? "Someone", photo, joined: true };
    return {
      person,
      /** The month they joined, such as 2026-12. */
      joinedIn: isMonth(joinedIn) ? joinedIn : undefined,
      lists: lists.map(withOwner),
    };
  } catch (error) {
    if (error instanceof AccountProblem && error.reason === "no_person") return undefined;
    throw error;
  }
}
export type PublicPerson = Awaited<ReturnType<typeof readPublicPerson>>;

/** The server gives the first of the month, for older apps. It is no day that anyone went. */
const onlyMonth = (entry: SharedEntry): SharedEntry =>
  entry.visit
    ? { ...entry, visit: { ...entry.visit, visitedOn: entry.visit.visitedOn.slice(0, 7) } }
    : entry;

/** Everything that people who aren't in a public list may see of it. */
export async function readPublicList(listId: string) {
  const entries: SharedEntry[] = [];
  for (let after = ""; ;) {
    const page = (await ask("GET", `${publicPath(listId)}${after}`)) as {
      name: string;
      ownerId: string;
      people: (Omit<Member, "name"> & { name: string | null })[];
      entries: RawEntry[];
      guests?: RawGuest[];
      more: boolean;
      asOf: number;
    };
    entries.push(...page.entries.flatMap((entry) => entryFrom(entry) ?? []).map(onlyMonth));
    const last = page.entries.at(-1);
    if (!page.more || !last) {
      const people = page.people.map((one) => ({ ...one, name: one.name ?? "Someone" }));
      const guests = guestsFrom(page.guests);
      return { name: page.name, ownerId: page.ownerId, asOf: page.asOf, people, guests, entries };
    }
    after = `?person=${encodeURIComponent(last.personId)}&after=${encodeURIComponent(last.id)}`;
  }
}
export type PublicList = Awaited<ReturnType<typeof readPublicList>>;

type RawGuest = { id: string; name: string | null; photo: string | null };
const guestsFrom = (guests: RawGuest[] = []) =>
  guests.map((one): Member => ({ ...one, name: one.name ?? "Someone", joined: false }));

type RawEntry = {
  id: string;
  personId: string;
  addedAt: number;
  kind: string;
  body: unknown;
  photosWait?: PhotosWait;
  hiddenPhotos?: SharedEntry["hiddenPhotos"];
  comments: SharedEntry["comments"];
  reactions: { personId: string; reaction: string; at: number }[];
  interested?: string[];
};

/** Someone else's phone wrote what is in here, so it is checked like anything from outside. */
function entryFrom({ body, kind, ...raw }: RawEntry): SharedEntry | undefined {
  if (!isRecord(body) || !isRecord(body.place)) return undefined;
  // The server leaves these out, and the checks for a diary expect them.
  const place = { ...body.place, id: "shared", createdAt: "shared" };
  if (!isPlace(place)) return undefined;
  const { id: _, createdAt: __, ...shared } = place;
  const entry = {
    id: raw.id,
    personId: raw.personId,
    addedAt: raw.addedAt,
    place: shared,
    photosWait: raw.photosWait,
    hiddenPhotos: raw.hiddenPhotos,
    comments: raw.comments,
    // A later version of the app may have more kinds.
    reactions: raw.reactions.filter((one): one is SharedEntry["reactions"][number] =>
      Object.hasOwn(reactions, one.reaction),
    ),
    interested: raw.interested,
  };
  if (kind === "want") return entry;
  const visit = { ...body, id: raw.id, placeId: "shared", people: [], createdAt: "shared" };
  if (kind !== "visit" || !isVisit(visit)) return undefined;
  const { visitedOn, score, wouldGoBack, dishes, photos, note } = visit;
  return { ...entry, visit: { visitedOn, score, wouldGoBack, dishes, photos, note } };
}

function listsFrom(answer: unknown): Lists {
  if (!isRecord(answer) || !isListOf(answer.lists, isRecord)) {
    throw new Error("The server's lists can't be read");
  }
  const named = <T extends { name: string | null }>(one: T) => ({
    ...one,
    name: one.name ?? "Someone",
  });
  const { lists, invitations } = answer as {
    lists: (Omit<SharedList, "people"> & {
      people: (Omit<Member, "name"> & { name: string | null })[];
    })[];
    invitations: (Omit<Invitation, "from"> & { from: string | null })[];
  };
  return {
    lists: lists.map((list) => ({ ...list, people: list.people.map(named) })),
    invitations: invitations.map(({ from, ...one }) => ({ ...one, from: from ?? "Someone" })),
  };
}
