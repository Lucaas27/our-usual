// A very large diary, all of it made up, and the same one every time. Written the way an account
// holds it, so that the phone can be filled with it and the made-up server can send it.

/** Always the same numbers, so that two runs measure the same diary. */
function dice(seed) {
  let state = seed;
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
  const upTo = (count) => Math.floor(next() * count);
  return { next, upTo, one: (list) => list[upTo(list.length)] };
}

const kinds = ["Coffee", "Restaurant", "Pub or bar", "Bakery", "Takeaway"];
const first = [
  "Copper",
  "Little",
  "Corner",
  "Old",
  "Garden",
  "Salt",
  "Paper",
  "Moon",
  "Fern",
  "Café",
];
const second = ["Kettle", "Table", "Lantern", "Spoon", "Oven", "Barrel", "Pantry", "Fox", "Plate"];
const foods = ["Ramen", "Flat white", "Fish and chips", "Dumplings", "Sourdough", "Crème brûlée"];
const styles = ["Spicy", "House", "Smoked", "Sunday", "Half", "Vegan", "Extra crispy"];
const names = ["Sam", "Priya", "Zoë", "Mum", "Tom", "Alex", "Beth", "Omar", "Dad", "Ines"];
const words =
  "sat by the window and shared everything it was busy but quick the sauce was better than last time ask for the corner table next visit too salty good value would order again".split(
    " ",
  );
const towns = [
  [-2.24, 53.48],
  [-0.12, 51.5],
  [-3.19, 55.95],
  [-1.55, 53.8],
  [-2.59, 51.45],
];

/** Changes as an account sends them, the oldest first, for one person. */
export function makeDiary({ visits = 5000, places = 1500, wants = 150, photos = 15000 } = {}) {
  const { next, upTo, one } = dice(20261226);
  const start = Date.UTC(2017, 0, 1);
  const end = Date.UTC(2026, 11, 20);
  const id = (kind, number) => `${kind}-${String(number).padStart(6, "0")}`;
  const all = Array.from({ length: places }, (_, number) => {
    // Most are around one town, as a real diary is.
    const [longitude, latitude] = next() < 0.6 ? towns[0] : one(towns);
    return {
      id: id("place", number),
      name: `${one(first)} ${one(second)} ${number % 7 === 0 ? "" : number}`.trim(),
      kind: one(kinds),
      // Some were added by hand, and those are told apart by their names.
      ...(number % 7 === 0
        ? { name: `By hand ${number}` }
        : { overtureId: `made-up-${number}`, address: `${upTo(200) + 1} Example Street` }),
      position: {
        longitude: longitude + (next() - 0.5) * 0.12,
        latitude: latitude + (next() - 0.5) * 0.08,
      },
      createdAt: "2017-01-01 12:00:00",
    };
  });
  const visited = all.slice(0, places - wants);
  let photo = 0;
  const changes = Array.from({ length: visits }, (_, number) => {
    const at = start + ((end - start) * number) / visits;
    const createdAt = new Date(at).toISOString();
    // Each place once, then the favourites again and again.
    const place = visited[number] ?? visited[Math.floor(next() ** 2 * visited.length)];
    const left = photos - photo;
    const count = Math.min(
      6,
      left,
      number === visits - 1 ? left : Math.round((left / (visits - number)) * 2 * next()),
    );
    const dishes = Array.from({ length: upTo(4) }, () => `${one(styles)} ${one(foods)}`);
    return {
      id: id("visit", number),
      kind: "visit",
      changedAt: at,
      body: {
        place,
        visitedOn: createdAt.slice(0, 10),
        score: Math.round((4 + next() * 6) * 10) / 10,
        ...(next() < 0.5 && { pricePence: 300 + upTo(6000) }),
        ...(next() < 0.6 && {
          note: Array.from({ length: 5 + upTo(40) }, () => one(words)).join(" "),
        }),
        dishes,
        dishRatings: [...new Set(dishes)]
          .filter(() => next() < 0.7)
          .map((dish) => ({ dish, rating: one(["loved", "loved", "ok", "not-again"]) })),
        people: [...new Set(Array.from({ length: upTo(4) }, () => one(names)))],
        photos: Array.from({ length: count }, () => `${id("photo", photo++)}.jpg`),
        lists: [],
        createdAt: createdAt.slice(0, 19).replace("T", " "),
      },
    };
  });
  for (const place of all.slice(places - wants)) {
    changes.push({
      id: place.overtureId ? `place:${place.overtureId}` : `name:${place.name.toLowerCase()}`,
      kind: "want",
      changedAt: end,
      body: { place, note: "Heard it was good", lists: [], createdAt: "2026-12-20 12:00:00" },
    });
  }
  // Whole milliseconds, as a phone writes them.
  return changes.map((change, index) => ({
    ...change,
    changedAt: Math.floor(change.changedAt),
    seq: index + 1,
  }));
}
