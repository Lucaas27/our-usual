import { useEffect, useMemo, useState } from "react";
import { useProfile } from "./account";
import { dishesAt } from "./dish-ratings";
import { findDishes, readListContent, useLists } from "./lists";
import { sameName } from "./names";
import { type PlaceInfo, samePlace, usePlaces } from "./places";

export type DishIdeas = {
  /** What this person had there before, the most often first. */
  mine: { name: string; times: number }[];
  /** What the people in their lists and in public lists had, by how many of them had it. */
  others: { name: string; people: number }[];
};

/** Dishes that someone may have had at a place, so that they needn't type them. */
export function useDishIdeas(place: PlaceInfo): DishIdeas {
  const places = usePlaces();
  const inLists = useDishesInLists(place);
  const inPublic = usePublicDishes(place.overtureId);
  return useMemo(() => {
    const saved = places.find((one) => samePlace(one, place));
    const mine = saved ? dishesAt(saved) : [];
    const others: DishIdeas["others"] = [];
    for (const { name, people } of [...inLists, ...inPublic]) {
      if (mine.some((one) => sameName(one.name, name))) continue;
      const known = others.find((one) => sameName(one.name, name));
      // Someone can be in both, so adding them up could count them twice.
      if (known) known.people = Math.max(known.people, people);
      else others.push({ name, people });
    }
    return { mine, others: others.sort((a, b) => b.people - a.people) };
  }, [places, place, inLists, inPublic]);
}

/** From the lists as this phone last saw them, so it works without signal. */
function useDishesInLists(place: PlaceInfo) {
  const me = useProfile()?.id;
  const { lists } = useLists();
  return useMemo(() => {
    const found = new Map<string, { name: string; who: Set<string> }>();
    for (const entry of lists.flatMap(({ id }) => readListContent(id)?.entries ?? [])) {
      if (entry.personId === me || !samePlace(entry.place, place)) continue;
      for (const name of entry.visit?.dishes ?? []) {
        const key = name.trim().toLocaleLowerCase("en-GB");
        const dish = found.get(key) ?? { name: name.trim(), who: new Set() };
        dish.who.add(entry.personId);
        found.set(key, dish);
      }
    }
    return [...found.values()].map(({ name, who }) => ({ name, people: who.size }));
  }, [lists, me, place]);
}

const none: DishIdeas["others"] = [];

function usePublicDishes(overtureId: string | undefined) {
  const me = useProfile()?.id;
  const [answer, setAnswer] = useState({ of: "", dishes: none });
  useEffect(() => {
    if (!me || !overtureId) return;
    let open = true;
    findDishes(overtureId).then(
      (dishes) => {
        if (open) setAnswer({ of: overtureId, dishes });
      },
      // Without signal there are fewer ideas, and typing still works.
      () => undefined,
    );
    return () => {
      open = false;
    };
  }, [me, overtureId]);
  return answer.of === overtureId ? answer.dishes : none;
}
