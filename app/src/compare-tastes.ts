import { type PersonScore, rounded, type SharedPlace } from "./list-places";

// How the scores of two people in a list compare. It knows only what both put in that list, never
// anything else from either diary. Nothing here asks the server or draws anything.

/** Two scores this close count as agreeing. */
export const closeEnough = 1;
/** With fewer places than this, one meal would decide it. */
export const fewestShared = 3;
/** A score that says someone loved a place. */
export const lovedFrom = 8;
const mostDisagreements = 3;
const mostLoved = 10;

export type Compared = { place: SharedPlace; mine: number; theirs: number; gap: number };

const scoreOf = (scores: PersonScore[], personId: string) => {
  const found = scores.find((one) => one.personId === personId);
  return found && rounded(found.score);
};

export function compareTastes(places: SharedPlace[], me: string, them: string) {
  const both: Compared[] = [];
  const loved: { place: SharedPlace; theirs: number }[] = [];
  for (const place of places) {
    const mine = scoreOf(place.scores, me);
    const theirs = scoreOf(place.scores, them);
    if (theirs === undefined) continue;
    // From the scores as they are shown, so that anyone can check it.
    if (mine !== undefined)
      both.push({ place, mine, theirs, gap: rounded(Math.abs(mine - theirs)) });
    else if (theirs >= lovedFrom) loved.push({ place, theirs });
  }
  const apart = both.filter(({ gap }) => gap > closeEnough);
  return {
    /** How many places both have reviewed. */
    shared: both.length,
    agreed: both.length - apart.length,
    disagreements: apart.sort((a, b) => b.gap - a.gap).slice(0, mostDisagreements),
    /** What the other person loved and this one hasn't reviewed in the list, the best first. */
    loved: loved.sort((a, b) => b.theirs - a.theirs).slice(0, mostLoved),
  };
}

/** Whoever this person has the most places in common with, to start from. */
export const closestTo = (places: SharedPlace[], me: string, others: string[]) =>
  others.reduce<string | undefined>(
    (best, one) =>
      best !== undefined &&
      compareTastes(places, me, best).shared >= compareTastes(places, me, one).shared
        ? best
        : one,
    undefined,
  );
