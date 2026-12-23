import type { PlaceRow } from "../../app/src/squares.ts";

/** A food or drink place as Overture describes it. */
export type OverturePlace = {
  id: string;
  name: string;
  /** From the widest category to the narrowest, such as food_and_drink, casual_eatery, bakery. */
  categories: string[];
  street: string | null;
  town: string | null;
  postcode: string | null;
  longitude: number;
  latitude: number;
  confidence: number;
};

// The app's own kinds. A test checks that they still match `kinds` in app/src/places.ts.
const kindOf: Record<string, string> = {
  non_alcoholic_beverage_venue: "Coffee",
  cafe: "Coffee",
  alcoholic_beverage_venue: "Pub or bar",
  gastropub: "Pub or bar",
  bakery: "Bakery",
  bagel_shop: "Bakery",
  dessert_shop: "Bakery",
  candy_store: "Bakery",
  fast_food_restaurant: "Takeaway",
  fish_and_chips_restaurant: "Takeaway",
  doner_kebab_restaurant: "Takeaway",
  sandwich_shop: "Takeaway",
  delicatessen: "Takeaway",
  food_truck_stand: "Takeaway",
  food_court: "Takeaway",
};
const anythingElse = "Restaurant";

export const kinds = [...new Set([...Object.values(kindOf), anythingElse])];

/** The narrowest category we know decides. People can change it in the app. */
export function toKind(categories: string[]) {
  const known = categories.findLast((category) => Object.hasOwn(kindOf, category));
  return known ? kindOf[known]! : anythingElse;
}

const tidy = (text: string | null) => (text ?? "").replace(/\s+/g, " ").trim();

const capitalised = (text: string) =>
  text
    .toLowerCase()
    .replace(/(^|[^\p{L}'’\d])(\p{L})/gu, (_, before, letter) => before + letter.toUpperCase());

/** Nearly a fifth of the addresses are in capitals, in whole or in part. */
const calm = (text: string) =>
  text === text.toUpperCase() ? capitalised(text) : text.replace(/\p{Lu}{4,}/gu, capitalised);

/** The street and town. The postcode stands in when there is no street. */
export function toAddress({ street, town, postcode }: OverturePlace) {
  // Some arrive wrapped in quote marks.
  const first = calm(tidy((street ?? "").replaceAll('"', "")));
  const second = calm(tidy(town));
  if (!first) return [second, tidy(postcode).toUpperCase()].filter(Boolean).join(", ");
  return !second || saysTown(first, second) ? first : `${first}, ${second}`;
}

const postcodeAtEnd = /,?\s+[a-z]{1,2}\d[a-z\d]?\s*\d[a-z]{2}$/;

/** As its own part or at the end. "Bath Road" isn't the town of Bath, nor "Canterbury" Bury. */
function saysTown(street: string, town: string) {
  const wanted = town.toLowerCase();
  const written = street.toLowerCase().replace(postcodeAtEnd, "");
  return written.endsWith(` ${wanted}`) || written.split(/,\s*/).includes(wanted);
}

const round = (value: number, places: number) => Number(value.toFixed(places));

/** Five decimal places is about a metre. */
export const toRow = (place: OverturePlace): PlaceRow => [
  place.id,
  tidy(place.name),
  toKind(place.categories),
  toAddress(place),
  round(place.longitude, 5),
  round(place.latitude, 5),
  round(place.confidence, 2),
];
