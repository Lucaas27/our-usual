import { coffee, pastry, pints, ramen } from "./drawings";

export type Visit = { date: string; score: number; note?: string };

export type Place = {
  id: string;
  name: string;
  kind: string;
  area: string;
  position: [longitude: number, latitude: number];
  drawing: string;
  drawingLabel: string;
  /** Newest first. Empty means "want to try". */
  visits: Visit[];
};

// Made-up places, so the screens can be seen before real ones exist. The app labels them as examples.
// The first feature replaces this list with the person's own places.
export const places: Place[] = [
  {
    id: "noodle-arch",
    name: "Noodle Arch",
    kind: "Restaurant",
    area: "Ancoats",
    position: [-2.2292, 53.4845],
    drawing: ramen,
    drawingLabel: "Drawing of a bowl of ramen",
    visits: [
      { date: "Wednesday 16 December", score: 10, note: "Spicy miso, extra egg." },
      { date: "Saturday 21 November", score: 9, note: "Shoyu ramen and gyoza to share." },
    ],
  },
  {
    id: "tile-street-coffee",
    name: "Tile Street Coffee",
    kind: "Coffee",
    area: "Northern Quarter",
    position: [-2.2365, 53.4828],
    drawing: coffee,
    drawingLabel: "Drawing of a flat white",
    visits: [{ date: "Friday 11 December", score: 9, note: "Flat white by the window." }],
  },
  {
    id: "the-weavers-rest",
    name: "The Weaver’s Rest",
    kind: "Pub",
    area: "Castlefield",
    position: [-2.2512, 53.4762],
    drawing: pints,
    drawingLabel: "Drawing of two pints on a bar",
    visits: [{ date: "Sunday 6 December", score: 8 }],
  },
  {
    id: "copper-loaf",
    name: "Copper Loaf",
    kind: "Bakery",
    area: "Piccadilly",
    position: [-2.2331, 53.4786],
    drawing: pastry,
    drawingLabel: "Drawing of a croissant with berries",
    visits: [],
  },
];

export const bestScore = (place: Place) =>
  place.visits.length > 0 ? Math.max(...place.visits.map((visit) => visit.score)) : undefined;

/** Highest score first. */
export const beenTo = (all: Place[]) =>
  all
    .filter((place) => place.visits.length > 0)
    .sort((a, b) => (bestScore(b) ?? 0) - (bestScore(a) ?? 0));

export const wantToTry = (all: Place[]) => all.filter((place) => place.visits.length === 0);
