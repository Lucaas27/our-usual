import type { DishRating } from "./dish-ratings";
import type { Kind } from "./places";
import { isDishRatings, isListOf, isRecord } from "./records";
import { forgetSetting, readSetting, saveSetting } from "./settings";
import type { PlaceChoice } from "./ui/place-picker";

// The new visit someone is writing, kept on this phone until they save it or throw it away. iOS can
// end the app while they answer a message, and a photo taken here is nowhere else.

/** Where the form was opened from, so that only the same one picks the visit up again. */
export type Start = {
  /** A place on this phone. */
  placeId?: string;
  /** A real place that was just on the map. */
  overtureId?: string;
  /** Ticks this list. */
  listId?: string;
  /** With `listId`, starts at the place of something in it: who put it there, and its ID. */
  from?: string;
  entry?: string;
};

export type WrittenVisit = {
  score?: number;
  dishes: string[];
  /** Missing from one that an older version kept. */
  dishRatings?: DishRating[];
  price: string;
  visitedOn: string;
  people: string[];
  note: string;
  shareNote?: boolean;
  /** Lists. */
  ticked: string[];
  /** The names of the new photos, because iOS moves their folder when the app updates. */
  photos: string[];
};

export type Draft = {
  start: Start;
  choice: PlaceChoice;
  /** What to call the place when asking about it. */
  placeName?: string;
  newKind?: { id: string; kind: Kind };
  visit: WrittenVisit;
};

/** Goes up when a draft from before can't be read any more. That one is then forgotten. */
const layout = 1;

export const saveDraft = (draft: Draft) =>
  saveSetting("draft", JSON.stringify({ ...draft, layout }));

export const forgetDraft = () => forgetSetting("draft");

export function readDraft(): Draft | undefined {
  try {
    const saved: unknown = JSON.parse(readSetting("draft") ?? "null");
    return isDraft(saved) ? saved : undefined;
  } catch (error) {
    console.error(error);
    return undefined;
  }
}

const isText = (value: unknown): value is string => typeof value === "string";

function isDraft(value: unknown): value is Draft & { layout: number } {
  if (!isRecord(value) || value.layout !== layout) return false;
  const { start, choice, visit } = value;
  return (
    isRecord(start) &&
    isRecord(choice) &&
    isRecord(visit) &&
    [visit.price, visit.visitedOn, visit.note].every(isText) &&
    [visit.dishes, visit.people, visit.ticked, visit.photos].every((list) =>
      isListOf(list, isText),
    ) &&
    (visit.dishRatings === undefined || isDishRatings(visit.dishRatings))
  );
}

/** Only what says where it started, in one order, so that two can be compared. */
export const startOf = ({ placeId, overtureId, listId, from, entry }: Start): Start => ({
  placeId,
  overtureId,
  listId,
  from,
  entry,
});

/** The draft that was started from the same place, if there is one. */
export function draftFrom(start: Start) {
  const draft = readDraft();
  const isSame = draft && JSON.stringify(startOf(draft.start)) === JSON.stringify(startOf(start));
  return isSame ? draft : undefined;
}
