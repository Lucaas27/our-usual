import { plainName, sameName } from "./names";
import type { Place, Visit } from "./places";

// How someone found each dish they had. Only they ever see it: the server gives nobody else a visit's
// `dishRatings`, and `server/test/dish-ratings.test.ts` proves it.
//
// The diary is read with this while the app starts, so it must not import `places.ts`, except for types.

/** The best first. These are kept in accounts, so never change what one means. */
export const ratings = ["loved", "ok", "not-again"] as const;
export type Rating = (typeof ratings)[number];

export const ratingWords: Record<Rating, string> = {
  loved: "Loved it",
  ok: "OK",
  "not-again": "Not again",
};

/** Kept beside the dishes, by name, because apps from before this send the dishes as they know them. */
export type DishRating = { dish: string; rating: Rating };

/** Undefined for a dish without one. Two of the same dish on a visit share theirs. */
export const ratingOf = (rated: DishRating[], name: string) =>
  rated.find(({ dish }) => sameName(dish, name))?.rating;

export const withRating = (rated: DishRating[], dish: string, rating?: Rating): DishRating[] => [
  ...rated.filter((one) => !sameName(one.dish, dish)),
  ...(rating ? [{ dish, rating }] : []),
];

/** What the last visit that rated this dish said, which is what counts. */
export const latestRating = ({ visits }: Place, name: string) => {
  for (const { dishRatings } of visits) {
    const rating = ratingOf(dishRatings, name);
    if (rating) return rating;
  }
  return undefined;
};

export type DishHad = {
  name: string;
  times: number;
  /** The latest one. */
  rating?: Rating;
  /** Those from visits before that, the best first. */
  before: { rating: Rating; times: number }[];
};

/** What you've had there and how often, the most often first and then the most recent. */
export function dishesAt({ visits }: Place): DishHad[] {
  const found = new Map<string, DishHad & { all: Rating[] }>();
  for (const { dishes, dishRatings } of visits) {
    for (const name of dishes) {
      const dish = found.get(plainName(name));
      if (dish) dish.times += 1;
      else found.set(plainName(name), { name, times: 1, before: [], all: [] });
    }
    for (const { dish, rating } of dishRatings) found.get(plainName(dish))?.all.push(rating);
  }
  return [...found.values()]
    .map(({ all: [rating, ...earlier], name, times }) => ({
      name,
      times,
      rating,
      before: ratings
        .map((one) => ({ rating: one, times: earlier.filter((other) => other === one).length }))
        .filter((one) => one.times > 0),
    }))
    .sort((a, b) => b.times - a.times);
}

/** "Loved it 3 times, rated OK once before". Empty when there is nothing before. */
export function beforeLine(before: DishHad["before"]) {
  if (before.length === 0) return "";
  const parts = before.map(({ rating, times }, index) => {
    const often = times === 1 ? "once" : `${times} times`;
    const words = rating === "loved" ? "loved it" : `rated ${ratingWords[rating]}`;
    return `${index === 0 ? words.charAt(0).toUpperCase() + words.slice(1) : words} ${often}`;
  });
  return `${parts.join(", ")} before`;
}

/** The dishes of a visit that this person still loves there, and that have one of these words. */
export const lovedDishes = (visit: Visit, place: Place, hasWord: (dish: string) => boolean) =>
  visit.dishRatings
    .filter(({ dish, rating }) => rating === "loved" && hasWord(dish))
    .filter(({ dish }) => latestRating(place, dish) === "loved")
    .map(({ dish }) => dish);
