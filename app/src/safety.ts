import { ask, hidePerson, refreshLists } from "./lists";

// Reporting and blocking. The server decides what someone sees afterwards, in every list. See
// `docs/adr/2026-12-24-blocking-is-checked-on-the-server.md`.

export const reasons = {
  child_in_danger: "A child may be in danger",
  unkind: "Unkind or bullying",
  sexual_or_violent: "Sexual or violent",
  spam: "Spam or made up",
  other: "Something else",
} as const;
export type Reason = keyof typeof reasons;

/** A person, something they put in a list, or with a list alone the name they gave it. */
export type Reported = {
  personId: string;
  listId?: string;
  entryId?: string;
  commentId?: string;
};

/** The server keeps no more of what someone adds. */
export const longestDetails = 1000;

/** Give the same `reportId` when trying again, so that it isn't sent twice. */
export async function report(reportId: string, what: Reported, reason: Reason, details = "") {
  await ask("PUT", `/reports/${reportId}`, {
    ...what,
    reason,
    ...(details.trim() && { details: details.trim() }),
  });
}

const blockPath = (personId: string) => `/blocks/${encodeURIComponent(personId)}`;

/** The server hides them from now on. Call `leaveBehind` once this person has read that. */
export async function block(personId: string) {
  await ask("PUT", blockPath(personId));
}

/** Takes someone who was blocked off this phone. */
export async function leaveBehind(personId: string) {
  hidePerson(personId);
  // They are blocked by now, so this mustn't look as if it had failed.
  await refreshLists().catch((error: unknown) => console.error(error));
}

export async function unblock(personId: string) {
  await ask("DELETE", blockPath(personId));
}

export async function readBlocked() {
  const { people } = (await ask("GET", "/blocks")) as {
    people: { id: string; name: string | null }[];
  };
  return people.map(({ id, name }) => ({ id, name: name ?? "Someone" }));
}
export type Blocked = Awaited<ReturnType<typeof readBlocked>>;
