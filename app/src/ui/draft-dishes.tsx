import { useState } from "react";
import { type DishRating, type Rating, ratingOf, withRating } from "../dish-ratings";
import { sameName } from "../names";
import { RatingSheet } from "./rating-sheet";

export const maxDishes = 20;

/** What someone had and how it was, on a visit that isn't saved yet. */
export function useDraftDishes(before: string[], rated: DishRating[]) {
  const [{ names, ratings }, set] = useState({ names: before, ratings: rated });
  return {
    names,
    ratings,
    isFull: names.length >= maxDishes,
    add: (name: string, rating?: Rating) =>
      set((now) => ({
        names: [...now.names, name],
        // Two of the same dish share a rating, so adding the second without one leaves it.
        ratings: rating ? withRating(now.ratings, name, rating) : now.ratings,
      })),
    /** Several at once, and none of them is asked about. */
    addAll: (more: string[]) => set((now) => ({ ...now, names: [...now.names, ...more] })),
    rate: (name: string, rating?: Rating) =>
      set((now) => ({ ...now, ratings: withRating(now.ratings, name, rating) })),
    removeAt: (index: number) =>
      set((now) => {
        const left = now.names.filter((_, other) => other !== index);
        const isLeft = ({ dish }: DishRating) => left.some((name) => sameName(name, dish));
        return { names: left, ratings: now.ratings.filter(isLeft) };
      }),
  };
}
export type DraftDishes = ReturnType<typeof useDraftDishes>;

/** A dish that is being asked about. `isNew` for one that an answer adds. */
export type Asked = { name: string; isNew: boolean };

export function AskAboutDish({
  asked: { name, isNew },
  dishes,
  onDone,
  onClose,
}: {
  asked: Asked;
  dishes: DraftDishes;
  /** After an answer. */
  onDone: () => void;
  /** Without one. */
  onClose: () => void;
}) {
  return (
    <RatingSheet
      dish={name}
      rating={ratingOf(dishes.ratings, name)}
      isNew={isNew}
      onRate={(rating) => {
        if (isNew) dishes.add(name, rating);
        else dishes.rate(name, rating);
        onDone();
      }}
      onClose={onClose}
    />
  );
}
