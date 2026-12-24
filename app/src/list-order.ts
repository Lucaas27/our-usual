import type { SharedList } from "./lists";
import type { Entry } from "./places";
import { finds } from "./uk-places";

/** The lists of this person's latest visits first. The rest stay in the order they came in. */
export function byUse(lists: SharedList[], entries: Entry[]) {
  // The diary has the latest visit first, so the first time a list comes up is its last use.
  const used = new Set(entries.flatMap(({ visit }) => visit.lists));
  const order = new Map([...used].map((id, index) => [id, index]));
  const place = ({ id }: SharedList) => order.get(id) ?? order.size;
  return {
    lists: [...lists].sort((a, b) => place(a) - place(b)),
    isUsed: ({ id }: SharedList) => used.has(id),
  };
}

/** Whether typing this finds a list, by its name or by someone else who is in it. */
export const findsList = (text: string, { name, people }: SharedList, me: string | undefined) =>
  text.trim() === "" ||
  finds(text, { name }) ||
  people.some((one) => one.joined && one.id !== me && finds(text, { name: one.name }));
