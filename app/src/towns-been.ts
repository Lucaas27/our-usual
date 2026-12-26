import type { Place } from "./places";
import type { Position } from "./squares";
import { cityAt } from "./towns";

export type TownBeen = {
  /** The town's name with its county, because some towns share a name. */
  id: string;
  name: string;
  /** The middle of the places there. */
  position: Position;
  /** The best first. */
  places: [Place, ...Place[]];
};

/** Looking through every town takes a moment, and a place never moves by itself. */
const known = new Map<string, ReturnType<typeof cityAt>>();
function cityOf(position: Position) {
  const key = `${position.longitude},${position.latitude}`;
  if (!known.has(key)) known.set(key, cityAt(position));
  return known.get(key);
}

const middle = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

/** Places by town, the town with the most first. Those with no position, or abroad, are only counted. */
export function townsBeen(places: Place[]) {
  const byTown = new Map<string, { name: string; places: Place[] }>();
  let elsewhere = 0;
  for (const place of places) {
    const city = place.position && cityOf(place.position);
    if (!city) {
      elsewhere += 1;
      continue;
    }
    const id = `${city.name}, ${city.county}`;
    const town = byTown.get(id) ?? { name: city.name, places: [] };
    town.places.push(place);
    byTown.set(id, town);
  }
  const towns = [...byTown].map(([id, town]): TownBeen => {
    const positions = town.places.flatMap(({ position }) => (position ? [position] : []));
    return {
      id,
      name: town.name,
      position: {
        longitude: middle(positions.map(({ longitude }) => longitude)),
        latitude: middle(positions.map(({ latitude }) => latitude)),
      },
      places: town.places.sort((a, b) => b.score - a.score) as [Place, ...Place[]],
    };
  });
  return {
    towns: towns.sort(
      (a, b) => b.places.length - a.places.length || b.places[0].score - a.places[0].score,
    ),
    elsewhere,
  };
}

export type Circle = {
  /** The one with the most places first. */
  towns: [TownBeen, ...TownBeen[]];
  places: number;
  /** The middle of the circle on the picture. */
  x: number;
  y: number;
  size: number;
  /** Where its name goes. Without room, only the list below the map has it. */
  label?: { left: number; top: number; width: number };
};

/** From 0 to 1 across the world, as every web map draws it. */
const flat = ({ longitude, latitude }: Position) => ({
  x: (longitude + 180) / 360,
  y: 0.5 - Math.asinh(Math.tan((latitude * Math.PI) / 180)) / (2 * Math.PI),
});
const round = ({ x, y }: { x: number; y: number }): Position => ({
  longitude: x * 360 - 180,
  latitude: (Math.atan(Math.sinh((0.5 - y) * 2 * Math.PI)) * 180) / Math.PI,
});

const labelHeight = 20;
type Box = { left: number; top: number; right: number; bottom: number };
const touches = (a: Box, b: Box) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/** A view that fits every town, with a circle for each. Towns too close to tell apart share one. */
export function drawTowns(towns: TownBeen[], { width, height }: { width: number; height: number }) {
  const points = towns.map(({ position }) => flat(position));
  const [west, east] = [Math.min, Math.max].map((end) => end(...points.map(({ x }) => x)));
  const [north, south] = [Math.min, Math.max].map((end) => end(...points.map(({ y }) => y)));
  const centre = { x: (west! + east!) / 2, y: (north! + south!) / 2 };
  // The widest circle, and room for the credit at the foot.
  const room = { x: width - 100, y: height - 100 };
  const across = Math.min(room.x / (east! - west!), room.y / (south! - north!));
  const zoom = Math.min(9.5, Math.log2(across / 512));
  const scale = 512 * 2 ** zoom;

  const circles: Circle[] = [];
  towns.forEach((town, index) => {
    const x = width / 2 + (points[index]!.x - centre.x) * scale;
    const y = height / 2 + (points[index]!.y - centre.y) * scale;
    const size = sizeFor(town.places.length);
    const near = circles.find(
      (circle) => Math.hypot(circle.x - x, circle.y - y) < (circle.size + size) / 2,
    );
    if (!near) {
      circles.push({ towns: [town], places: town.places.length, x, y, size });
      return;
    }
    near.towns.push(town);
    near.places += town.places.length;
    near.size = sizeFor(near.places);
  });
  const taken: Box[] = circles.map(({ x, y, size }) => ({
    left: x - size / 2,
    top: y - size / 2,
    right: x + size / 2,
    bottom: y + size / 2,
  }));
  for (const circle of circles) {
    const { x, y, size } = circle;
    // A little wider than the letters are.
    const wide = circleName(circle).length * 8 + 6;
    const away = size / 2 + 5;
    const spots = [
      { left: x + away, top: y - labelHeight / 2 },
      { left: x - away - wide, top: y - labelHeight / 2 },
      { left: x - wide / 2, top: y + away - 2 },
      { left: x - wide / 2, top: y - away - labelHeight + 2 },
    ];
    const spot = spots.find(({ left, top }) => {
      const box = { left, top, right: left + wide, bottom: top + labelHeight };
      return (
        left >= 4 &&
        top >= 4 &&
        box.right <= width - 4 &&
        box.bottom <= height - 30 &&
        !taken.some((other) => touches(box, other))
      );
    });
    if (!spot) continue;
    circle.label = { ...spot, width: wide };
    taken.push({ ...spot, right: spot.left + wide, bottom: spot.top + labelHeight });
  }
  return { centre: round(centre), zoom, circles };
}

const sizeFor = (places: number) => Math.min(72, Math.round(30 + Math.sqrt(places) * 6));

/** "Manchester", or "Manchester +2" for a circle that others share. */
export const circleName = ({ towns: [first, ...others] }: Circle) =>
  others.length > 0 ? `${first.name} +${others.length}` : first.name;
