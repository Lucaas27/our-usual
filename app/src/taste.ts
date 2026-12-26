import { latestRating } from "./dish-ratings";
import { plainName } from "./names";
import { type Entry, type Kind, kinds, type Person, type Place, type Visit } from "./places";

// What the diary says about this person's taste. All of it is worked out on the phone.

/** Before this many visits there is nothing true to say. */
export const enoughVisits = 5;

/** A year such as "2026", or everything. */
export type Period = "all" | (string & {});

const yearOf = ({ visit }: Entry) => visit.visitedOn.slice(0, 4);

/** The years with a visit, the latest first. */
export const yearsOf = (entries: Entry[]) => [...new Set(entries.map(yearOf))];

/** The latest year with enough visits to say something, so that January doesn't start empty. */
export const firstPeriod = (entries: Entry[]): Period =>
  yearsOf(entries).find(
    (year) => entries.filter((entry) => yearOf(entry) === year).length >= enoughVisits,
  ) ?? "all";

export type LovedDish = { name: string; times: number; place: Place; photo?: string };

export type MonthOut = {
  /** Like 2026-12. */
  month: string;
  visits: number;
  /** The visit with the highest score among those with a photo, or else among them all. */
  best?: Entry;
};

export type Taste = {
  visits: number;
  /** To one decimal place. */
  average: number;
  /** Every place visited in this time, the one visited last first. */
  places: Place[];
  /** Those first visited in this time. */
  newPlaces: number;
  /** The ones had most often first. */
  loved: LovedDish[];
  /** Only somewhere visited more than once. */
  mostVisited?: { place: Place; visits: number };
  mostWith?: Person;
  /** Those with visits, in the order the app always has them. */
  kinds: { kind: Kind; visits: number }[];
  /** Every month of a year up to now. Empty for all time. */
  months: MonthOut[];
};

/** The highest, and the first of those that are equal. */
const most = <T>(all: T[], of: (one: T) => number) =>
  all.reduce<T | undefined>((top, one) => (top && of(top) >= of(one) ? top : one), undefined);

/** `entries` must have the latest first, as the diary does. `now` is a day, like 2026-12-23. */
export function tasteOf(entries: Entry[], period: Period, now: string): Taste {
  const chosen = period === "all" ? entries : entries.filter((entry) => yearOf(entry) === period);
  const byPlace = new Map<string, { place: Place; visits: Visit[] }>();
  const byKind = new Map<Kind, number>();
  const byPerson = new Map<string, Person>();
  for (const { visit, place } of chosen) {
    const found = byPlace.get(place.id);
    if (found) found.visits.push(visit);
    else byPlace.set(place.id, { place, visits: [visit] });
    byKind.set(place.kind, (byKind.get(place.kind) ?? 0) + 1);
    for (const name of visit.people) {
      const person = byPerson.get(plainName(name));
      if (person) person.visits += 1;
      else byPerson.set(plainName(name), { name, visits: 1 });
    }
  }
  const been = [...byPlace.values()];
  const top = most(been, ({ visits }) => visits.length);
  const total = chosen.reduce((sum, { visit }) => sum + visit.score, 0);
  return {
    visits: chosen.length,
    average: chosen.length === 0 ? 0 : Math.round((total / chosen.length) * 10) / 10,
    places: been.map(({ place }) => place),
    newPlaces: been.filter(
      ({ place }) => period === "all" || place.visits.at(-1)?.visitedOn.startsWith(period),
    ).length,
    loved: been.flatMap(lovedAt).sort((a, b) => b.times - a.times),
    mostVisited:
      top && top.visits.length > 1 ? { place: top.place, visits: top.visits.length } : undefined,
    mostWith: most([...byPerson.values()], ({ visits }) => visits),
    kinds: kinds.flatMap((kind) => {
      const visits = byKind.get(kind);
      return visits ? [{ kind, visits }] : [];
    }),
    months: period === "all" ? [] : monthsOf(chosen, period, now),
  };
}

/** The dishes this person still loves there, with how often they had each in these visits. */
function lovedAt({ place, visits }: { place: Place; visits: Visit[] }): LovedDish[] {
  const had = new Map<string, LovedDish>();
  for (const { dishes, photos } of visits) {
    // Two of the same dish on one visit are still one time.
    for (const name of new Map(dishes.map((dish) => [plainName(dish), dish])).values()) {
      const dish = had.get(plainName(name)) ?? { name, times: 0, place };
      dish.times += 1;
      dish.photo ??= photos[0];
      had.set(plainName(name), dish);
    }
  }
  return [...had.values()].filter(({ name }) => latestRating(place, name) === "loved");
}

function monthsOf(entries: Entry[], year: string, now: string): MonthOut[] {
  const count = now.startsWith(year) ? Number(now.slice(5, 7)) : 12;
  return Array.from({ length: count }, (_, index) => {
    const month = `${year}-${String(index + 1).padStart(2, "0")}`;
    const all = entries.filter(({ visit }) => visit.visitedOn.startsWith(month));
    const pictured = all.filter(({ visit }) => visit.photos.length > 0);
    return {
      month,
      visits: all.length,
      best: most(pictured.length > 0 ? pictured : all, ({ visit }) => visit.score),
    };
  });
}

/** The month with the most visits, or two that are equal. With more, no month stands out. */
export function busiestMonths(months: MonthOut[]) {
  const highest = Math.max(0, ...months.map(({ visits }) => visits));
  const busiest = months.filter(({ visits }) => visits === highest);
  return highest > 1 && busiest.length <= 2 ? busiest.map(({ month }) => month) : [];
}
