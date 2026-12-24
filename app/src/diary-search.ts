import type { Entry, Want } from "./places";

/** One letter at a time without its accent or capital, so a match can be found in the original. */
const letters = (text: string) => Array.from(text.normalize("NFC"));
const plain = (letter: string) =>
  Array.from(letter.normalize("NFD").toLocaleLowerCase("en-GB"))[0] ?? "";
// Phones type curly apostrophes, and people search with either.
const fold = (text: string) => letters(text.replaceAll("’", "'")).map(plain);

const wordsIn = (text: string) => fold(text).join("").split(/\s+/).filter(Boolean);

/** Whether every word is somewhere in these, in any order. */
const hasAll = (words: string[], fields: (string | undefined)[]) => {
  const text = fields.map((field) => fold(field ?? "").join("")).join("\n");
  return words.every((word) => text.includes(word));
};

/** Visits and places to try that mention every word you typed. */
export function searchDiary(text: string, entries: Entry[], wants: Want[]) {
  const words = wordsIn(text);
  if (words.length === 0) return { entries: [], wants: [] };
  return {
    entries: entries.filter(({ place, visit }) =>
      hasAll(words, [
        place.name,
        place.kind,
        place.address,
        ...visit.dishes,
        ...visit.people,
        visit.note,
      ]),
    ),
    wants: wants.filter(({ name, kind, address, note }) =>
      hasAll(words, [name, kind, address, note]),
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
