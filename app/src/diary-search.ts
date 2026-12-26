import { lovedDishes } from "./dish-ratings";
import type { Entry, Want } from "./places";

/** One letter at a time without its accent or capital, so a match can be found in the original. */
const letters = (text: string) => Array.from(text.normalize("NFC"));
const plain = (letter: string) =>
  Array.from(letter.normalize("NFD").toLocaleLowerCase("en-GB"))[0] ?? "";
// Phones type curly apostrophes, and people search with either.
const fold = (text: string) => letters(text.replaceAll("’", "'")).map(plain);

const wordsIn = (text: string) => fold(text).join("").split(/\s+/).filter(Boolean);

const isPlainText = /^[\0-\x7f]*$/;
/** The same letters as `fold` gives. Most text has no accents, and the phone's own way is far quicker. */
const foldAll = (text: string) =>
  isPlainText.test(text) ? text.toLowerCase() : fold(text).join("");

/**
 * What can be found in each visit and place to try, ready to look through. Changing the diary makes
 * new ones of them, so nothing here is ever out of date, and the old ones go by themselves.
 */
const ready = new WeakMap<object, string>();
function textOf(one: object, fields: () => (string | undefined)[]) {
  let text = ready.get(one);
  if (text === undefined) {
    text = fields()
      .map((field) => foldAll(field ?? ""))
      .join("\n");
    ready.set(one, text);
  }
  return text;
}

/** Whether every word is somewhere in it, in any order. */
const hasAll = (words: string[], text: string) => words.every((word) => text.includes(word));

/** The dishes on a visit that you loved and that have a word you typed. */
export function lovedMatches(text: string, { visit, place }: Entry) {
  const words = wordsIn(text);
  return lovedDishes(visit, place, (dish) => {
    const folded = foldAll(dish);
    return words.some((word) => folded.includes(word));
  });
}

/**
 * Visits and places to try that mention every word you typed. Visits with a dish that you loved, and
 * that you may be looking for, come first.
 */
export function searchDiary(text: string, entries: Entry[], wants: Want[]) {
  const words = wordsIn(text);
  if (words.length === 0) return { entries: [], wants: [] };
  const found = entries.filter(({ place, visit }) =>
    hasAll(
      words,
      textOf(visit, () => [
        place.name,
        place.kind,
        place.address,
        ...visit.dishes,
        ...visit.people,
        visit.note,
      ]),
    ),
  );
  const loved = new Set(found.filter((entry) => lovedMatches(text, entry).length > 0));
  return {
    entries: [...loved, ...found.filter((entry) => !loved.has(entry))],
    wants: wants.filter((want) =>
      hasAll(
        words,
        textOf(want, () => [want.name, want.kind, want.address, want.note]),
      ),
    ),
  };
}

/** Splits text into parts, saying which ones match what was typed. */
export function markMatches(text: string, typed: string) {
  const original = letters(text);
  const folded = fold(text);
  const marked = original.map(() => false);
  for (const word of wordsIn(typed).map((found) => Array.from(found))) {
    for (let at = 0; at + word.length <= folded.length; at += 1) {
      if (word.every((letter, index) => folded[at + index] === letter)) {
        marked.fill(true, at, at + word.length);
      }
    }
  }
  const parts: { text: string; matches: boolean }[] = [];
  original.forEach((letter, index) => {
    const last = parts.at(-1);
    if (last && last.matches === marked[index]) last.text += letter;
    else parts.push({ text: letter, matches: marked[index]! });
  });
  return parts;
}

/** The part of a note around its first match, or nothing if the match is elsewhere. */
export function noteAround(note: string | undefined, typed: string) {
  if (!note) return undefined;
  const flat = note.replace(/\s+/g, " ");
  const [first, second] = markMatches(flat, typed);
  if (!first?.matches && !second) return undefined;
  const before = first?.matches ? "" : (first?.text ?? "");
  if (before.length <= 40) return flat;
  // Starts at a whole word a little before the match.
  const from = before.indexOf(" ", before.length - 30) + 1 || before.length;
  return `…${flat.slice(from)}`;
}
