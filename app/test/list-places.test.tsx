import {
  arrange,
  cupsOf,
  entryToFollow,
  findPlace,
  type Group,
  groupPlaces,
  interestLine,
  namesOf,
  newsIn,
  pickTogether,
  shotsOf,
} from "../src/list-places";
import type { SharedEntry } from "../src/lists";

let made = 0;
const noodles = { name: "Noodle Arch", kind: "Restaurant", overtureId: "n1" } as const;

const visit = (
  personId: string,
  score: number,
  place: SharedEntry["place"] = noodles,
  more: Partial<NonNullable<SharedEntry["visit"]>> = {},
): SharedEntry => {
  made += 1;
  return {
    id: `v${made}`,
    personId,
    addedAt: made,
    place,
    visit: { visitedOn: "2026-12-20", score, dishes: [], photos: [], ...more },
    comments: [],
    reactions: [],
  };
};
const want = (personId: string, place: SharedEntry["place"] = noodles): SharedEntry => {
  const { visit: _, ...entry } = visit(personId, 1, place);
  return entry;
};
const only = (entries: SharedEntry[]) => {
  const places = groupPlaces(entries);
  expect(places).toHaveLength(1);
  return places[0]!;
};

beforeEach(() => (made = 0));

it("shows two people's scores for one place side by side", () => {
  const place = only([visit("alex", 9.4), visit("sam", 8, { ...noodles, name: "NOODLE ARCH" })]);
  expect(cupsOf(place, "alex")).toEqual({ mine: 9.4, other: { personId: "sam", score: 8 } });
  expect(cupsOf(place, "sam")).toEqual({ mine: 8, other: { personId: "alex", score: 9.4 } });
});

it("shows five people's average, with this person's score in it", () => {
  const place = only([
    visit("alex", 9.4),
    visit("mina", 9),
    visit("priya", 8.5),
    visit("sam", 8),
    visit("tom", 6.6),
  ]);
  expect(cupsOf(place, "alex")).toEqual({ mine: 9.4, other: { people: 5, score: 8.3 } });
  expect(place.scores.map(({ personId }) => personId)).toEqual([
    "alex",
    "mina",
    "priya",
    "sam",
    "tom",
  ]);
});

it("counts someone who went twice once", () => {
  const place = only([
    visit("sam", 10),
    visit("sam", 9),
    visit("sam", 8),
    visit("alex", 5),
    visit("tom", 4),
  ]);
  // The average of 9, 5 and 4, not of all five visits.
  expect(cupsOf(place, "alex")).toEqual({ mine: 5, other: { people: 3, score: 6 } });
  expect(cupsOf(only([visit("sam", 8), visit("sam", 7.5)]), "alex")).toEqual({
    mine: undefined,
    other: { personId: "sam", score: 7.8 },
  });
});

it("leaves out what nobody has said", () => {
  expect(cupsOf(only([visit("alex", 7)]), "alex")).toEqual({ mine: 7, other: undefined });
  expect(cupsOf(only([want("sam")]), "alex")).toEqual({ mine: undefined, other: undefined });
  // Two others have been, so neither one's score can stand for both.
  expect(cupsOf(only([visit("sam", 8), visit("tom", 7)]), "alex")).toEqual({
    mine: undefined,
    other: { people: 2, score: 7.5 },
  });
});

it("matches by ID, and by name only when neither has one", () => {
  const byHand = { name: "Test Café", kind: "Coffee" } as const;
  const places = groupPlaces([
    visit("alex", 8, byHand),
    visit("sam", 7, { ...byHand, name: " test CAFÉ " }),
    visit("sam", 6, { ...byHand, overtureId: "c1", address: "1 Test Street" }),
    visit("tom", 6, { ...byHand, overtureId: "c2" }),
  ]);
  expect(
    groupPlaces([visit("alex", 8, byHand), visit("sam", 7, { ...byHand, name: "Other" })]),
  ).toHaveLength(2);
  expect(places.map(({ visits }) => visits.length).sort()).toEqual([1, 1, 2]);
  expect(places.every(({ sharesName }) => sharesName)).toBe(true);
  expect(groupPlaces([visit("alex", 8), visit("sam", 7, byHand)])[0]?.sharesName).toBe(false);
  // Any spelling finds it, so the address of its screen lasts when one of them leaves.
  const [shared] = groupPlaces([visit("alex", 8, byHand)]);
  expect(findPlace(places, shared!.key)?.scores).toHaveLength(2);
  expect(findPlace(places, "name:nowhere")).toBeUndefined();
});

it("puts a place that someone has been to only in Been, and keeps who wants to go", () => {
  const other = { name: "Copper Loaf", kind: "Bakery", overtureId: "b1" } as const;
  const { latest, been, toTry } = arrange(
    groupPlaces([want("alex"), visit("sam", 8), want("sam", other)]),
  );
  expect(latest?.place.name).toBe("Noodle Arch");
  expect(latest?.wants.map(({ personId }) => personId)).toEqual(["alex"]);
  expect(been).toEqual([latest]);
  expect(toTry.map(({ place }) => place.name)).toEqual(["Copper Loaf"]);
});

it("puts the one reviewed last at the top, and lists them all with the best first, by people and not by visits", () => {
  const place = (name: string) => ({ name, kind: "Coffee", overtureId: name }) as const;
  const { latest, been } = arrange(
    groupPlaces([
      // By visits this would average 8.5, but by people it is 6.
      visit("sam", 10, place("Often")),
      visit("sam", 10, place("Often")),
      visit("sam", 10, place("Often")),
      visit("alex", 2, place("Often")),
      visit("alex", 7, place("Once")),
      visit("alex", 1, place("Last")),
    ]),
  );
  expect(latest?.place.name).toBe("Last");
  expect(been.map((one) => one.place.name)).toEqual(["Once", "Often", "Last"]);
});

it("starts a visit from someone else's latest one", () => {
  const place = only([
    want("tom"),
    visit("alex", 8, noodles, { visitedOn: "2026-12-22" }),
    visit("sam", 8, noodles, { visitedOn: "2026-12-21" }),
    visit("sam", 8, noodles, { visitedOn: "2026-12-01" }),
  ]);
  expect(entryToFollow(place, "alex").id).toBe("v3");
  expect(entryToFollow(only([want("alex")]), "alex").personId).toBe("alex");
});

it("shows the photos of the best visit first", () => {
  const place = only([
    visit("alex", 5, noodles, { photos: ["a.jpg"] }),
    visit("sam", 9, noodles, { photos: ["b.jpg", "c.jpg"] }),
  ]);
  expect(shotsOf(place).map(({ photo }) => photo)).toEqual(["b.jpg", "c.jpg", "a.jpg"]);
});

it("says what's new from the others, and never what this person did", () => {
  const old = visit("sam", 8);
  const mine = {
    ...visit("alex", 9),
    comments: [
      { id: "1", personId: "alex", words: "Mine", at: 99 },
      { id: "2", personId: "sam", words: "New", at: 50 },
    ],
    reactions: [{ personId: "mina", reaction: "fire", at: 40 } as const],
  };
  const entries = [old, mine, { ...want("mina"), addedAt: 45 }];
  expect(newsIn(entries, 3, "alex")).toEqual({
    total: 3,
    from: ["sam", "mina"],
    text: "a comment, a reaction and a place to try",
  });
  expect(newsIn(entries, 1, "alex")?.text).toBe("a comment");
  expect(newsIn(entries, 0, "alex")).toBeUndefined();
  expect(newsIn([visit("sam", 8), visit("sam", 7)], 2, "alex")?.text).toBe("2 reviews");
  expect(newsIn([want("sam"), want("sam")], 2, "alex")?.text).toBe("2 places to try");
});

it("names people, and someone who has left", () => {
  const person = (id: string, name: string) => ({ id, name, photo: null, joined: true });
  const group: Group = {
    listId: "us",
    me: "alex",
    people: [person("alex", "Alex"), person("sam", "Sam")],
  };
  expect(namesOf(group, ["alex", "sam", "gone"])).toBe("Sam, Someone and you");
});

describe("where people in a list would all go", () => {
  const groupOf = (...ids: string[]): Group => ({
    listId: "us",
    me: "alex",
    people: ids.map((id) => ({
      id,
      name: id === "sam" ? "Sam" : "Mina",
      photo: null,
      joined: true,
    })),
  });
  const wanted = (name: string, ...interested: string[]) => ({
    ...want("sam", { ...noodles, name, overtureId: name }),
    interested,
  });
  const names = (group: Group, entries: SharedEntry[]) =>
    pickTogether(group, arrange(groupPlaces(entries)).toTry).map(({ place }) => place.name);

  it("needs both of two people, and never counts someone who left", () => {
    const entries = [
      wanted("One", "alex"),
      wanted("Both", "alex", "sam"),
      wanted("Left", "alex", "tom"),
      // From an answer kept by an older app.
      want("sam", { ...noodles, name: "Old", overtureId: "Old" }),
    ];
    expect(names(groupOf("alex", "sam"), entries)).toEqual(["Both"]);
  });

  it("puts what most of a group would go to first, whoever's entry each marked", () => {
    const entries = [
      wanted("One", "mina"),
      wanted("None"),
      wanted("Three", "alex", "sam"),
      { ...want("mina", { ...noodles, name: "Three", overtureId: "Three" }), interested: ["mina"] },
      wanted("Two", "sam", "mina"),
    ];
    expect(names(groupOf("alex", "sam", "mina"), entries)).toEqual(["Three", "Two", "One"]);
  });

  it("says who", () => {
    const [pair, three] = [groupOf("alex", "sam"), groupOf("alex", "sam", "mina")];
    expect(interestLine(pair, [])).toBeUndefined();
    expect(interestLine(pair, ["alex"])).toBe("You’re interested");
    expect(interestLine(pair, ["sam"])).toBe("Sam is interested");
    expect(interestLine(pair, ["alex", "sam"])).toBe("You’re both interested");
    expect(interestLine(three, ["alex", "sam"])).toBe("2 of 3 interested: Sam and you");
    expect(interestLine(three, ["alex", "sam", "mina"])).toBe("All 3 of you are interested");
  });
});
