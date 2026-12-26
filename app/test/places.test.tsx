import { renderHook } from "@testing-library/react-native";
import { db } from "../src/db";
import {
  changeVisit,
  dateName,
  dayName,
  gapName,
  peopleIn,
  putWantInList,
  reloadPlaces,
  saveVisit,
  saveWant,
  toPence,
  today,
  usePlaces,
  useWants,
} from "../src/places";

const saved = async () => (await renderHook(() => usePlaces())).result.current;
const wanted = async () => (await renderHook(() => useWants())).result.current;

beforeEach(() => {
  db.execSync("DELETE FROM visits; DELETE FROM wants; DELETE FROM places;");
  reloadPlaces();
});

it("puts the best average score first, then the most recent, and each place's newest visit first", async () => {
  saveVisit({ place: { name: "Old nine", kind: "Coffee" }, score: 9, visitedOn: "2026-01-01" });
  saveVisit({ place: { name: "New nine", kind: "Bakery" }, score: 9, visitedOn: "2026-02-01" });
  saveVisit({ place: { name: "Ten", kind: "Takeaway" }, score: 10, visitedOn: "2025-01-01" });
  saveVisit({ place: { name: "Ten", kind: "Takeaway" }, score: 9, visitedOn: "2026-03-01" });
  const places = await saved();
  expect(places.map(({ name }) => name)).toEqual(["Ten", "New nine", "Old nine"]);
  expect(places[0]?.visits.map(({ score }) => score)).toEqual([9, 10]);
  expect(places[0]?.score).toBe(9.5);
});

it("treats the same name in a different case as the same place", async () => {
  saveVisit({ place: { name: "Test Café", kind: "Coffee" }, score: 6 });
  saveVisit({ place: { name: " test CAFÉ ", kind: "Bakery" }, score: 7 });
  const places = await saved();
  expect(places).toHaveLength(1);
  expect(places[0]).toMatchObject({ name: "Test Café", kind: "Coffee", score: 6.5 });
});

it("saves nothing at all when part of a visit is refused", async () => {
  expect(() => saveVisit({ place: { name: "Test Café", kind: "Coffee" }, score: 11 })).toThrow(
    "CHECK constraint",
  );
  expect(db.getAllSync("SELECT * FROM places")).toEqual([]);
});

it("keeps one decimal place in a score, and in the average", async () => {
  saveVisit({ place: { name: "Test Café", kind: "Coffee" }, score: 9.2 });
  saveVisit({ place: { name: "Test Café", kind: "Coffee" }, score: 8.45 });
  expect(await saved()).toMatchObject([{ score: 8.9, visits: [{ score: 8.5 }, { score: 9.2 }] }]);
});

it("changes everything about a visit and nothing about another", async () => {
  const place = { name: "Test Café", kind: "Coffee" as const };
  saveVisit({ place, score: 5, visitedOn: "2026-01-01", dishes: ["Tea"], people: ["Alex"] });
  saveVisit({ place, score: 6, visitedOn: "2026-02-01", dishes: ["Tea", "Cake"], note: "Hm" });
  const visit = (await saved())[0]!.visits[0];
  changeVisit(visit.id, {
    score: 9.1,
    visitedOn: "2025-12-31",
    dishRatings: [{ dish: "cake", rating: "loved" }],
    dishes: ["Cake", " Filter ", ""],
    people: ["Priya"],
    pricePence: 780,
    removedPhotos: [],
    newPhotos: [],
  });
  expect((await saved())[0]!.visits).toMatchObject([
    { score: 5, dishes: ["Tea"], people: ["Alex"] },
    {
      id: visit.id,
      score: 9.1,
      visitedOn: "2025-12-31",
      dishRatings: [{ dish: "Cake", rating: "loved" }],
      dishes: ["Cake", "Filter"],
      people: ["Priya"],
      pricePence: 780,
      note: undefined,
    },
  ]);
});

it("changes nothing when part of a change is refused", async () => {
  saveVisit({ place: { name: "Test Café", kind: "Coffee" }, score: 6, dishes: ["Tea"] });
  const before = await saved();
  const { id } = before[0]!.visits[0];
  expect(() =>
    changeVisit(id, { score: 11, dishes: ["Cake"], removedPhotos: [], newPhotos: [] }),
  ).toThrow("CHECK constraint");
  reloadPlaces();
  expect(await saved()).toEqual(before);
});

it("lists people once each, the most recent first", async () => {
  const at = (name: string, visitedOn: string, people: string[]) =>
    saveVisit({ place: { name, kind: "Coffee" }, score: 6, visitedOn, people });
  at("One", "2026-01-01", ["Mum", "Alex"]);
  at("Two", "2026-03-01", ["alex"]);
  at("Three", "2026-02-01", ["Priya"]);
  expect(peopleIn(await saved())).toEqual([
    { name: "alex", visits: 2 },
    { name: "Priya", visits: 1 },
    { name: "Mum", visits: 1 },
  ]);
});

it.each([
  ["12", 1200],
  ["£12.5", 1250],
  ["3,05", 305],
  ["", undefined],
  ["12.505", undefined],
  ["-4", undefined],
])("reads the price %j as %j pence", (text, pence) => {
  expect(toPence(text)).toBe(pence);
});

it("uses the phone's own date late at night", () => {
  expect(today(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
});

it("names the day, with the year only for other years", () => {
  expect(dayName(today())).toBe("Today");
  expect(dayName("2020-02-29")).toContain("29 February 2020");
});

it("moves a place from want to try to been when you log a visit, whatever case you type", async () => {
  saveWant({ name: "Test Bakery", kind: "Bakery", note: "Try the buns" });
  saveVisit({ place: { name: "test bakery", kind: "Coffee" }, score: 8 });
  expect(await wanted()).toEqual([]);
  expect(await saved()).toMatchObject([{ name: "Test Bakery", kind: "Bakery", score: 8 }]);
  expect(db.getAllSync("SELECT * FROM places")).toHaveLength(1);
});

it("keeps a place on want to try when its visit can't be saved", async () => {
  saveWant({ name: "Test Bakery", kind: "Bakery" });
  expect(() => saveVisit({ place: { name: "Test Bakery", kind: "Bakery" }, score: 11 })).toThrow(
    "CHECK constraint",
  );
  reloadPlaces();
  expect(await wanted()).toMatchObject([{ name: "Test Bakery" }]);
});

it("won't add a place that's already in either tab", async () => {
  saveVisit({ place: { name: "Test Café", kind: "Coffee" }, score: 8 });
  saveWant({ name: "Test Bakery", kind: "Bakery" });
  expect(() => saveWant({ name: "test café", kind: "Coffee" })).toThrow("Already");
  expect(() => saveWant({ name: " TEST bakery", kind: "Bakery" })).toThrow("Already");
  expect(await wanted()).toHaveLength(1);
});

describe("real places", () => {
  const branch = (number: number) => ({
    name: "Test Chain",
    kind: "Coffee" as const,
    overtureId: `made-up-${number}`,
    address: `${number} Example St`,
    position: { longitude: -2.24, latitude: 53.48 + number / 1000 },
  });

  it("keeps two branches of a chain apart, each with its own address and position", async () => {
    saveVisit({ place: branch(1), score: 9 });
    saveVisit({ place: branch(2), score: 5 });
    saveVisit({ place: branch(1), score: 7 });
    expect(await saved()).toMatchObject([
      { ...branch(1), score: 8, sharesName: true },
      { ...branch(2), score: 5, sharesName: true },
    ]);
  });

  it("knows a real place by its ID even when its public name changes", async () => {
    saveWant(branch(1));
    saveVisit({ place: { ...branch(1), name: "Test Chain Coffee" }, score: 8 });
    expect(await wanted()).toEqual([]);
    expect(await saved()).toMatchObject([{ name: "Test Chain", score: 8 }]);
  });

  it("lets you want to try one branch after visiting another, but not the same one twice", async () => {
    saveVisit({ place: branch(1), score: 8 });
    saveWant(branch(2));
    expect(() => saveWant(branch(2))).toThrow("Already");
    expect(() => saveWant(branch(1))).toThrow("Already");
    expect(await wanted()).toMatchObject([branch(2)]);
  });

  it("doesn't guess that a name typed by hand is a real place with that name", async () => {
    saveVisit({ place: { name: "Test Chain", kind: "Coffee" }, score: 4 });
    saveVisit({ place: branch(1), score: 8 });
    saveVisit({ place: { name: "test chain", kind: "Coffee" }, score: 6 });
    expect(await saved()).toMatchObject([
      { overtureId: "made-up-1", score: 8 },
      { overtureId: undefined, score: 5 },
    ]);
  });

  it("adds a visit to exactly the place you chose from your list", async () => {
    saveVisit({ place: branch(1), score: 8 });
    saveVisit({ place: branch(2), score: 6 });
    const second = (await saved())[1]!;
    saveVisit({ place: { id: second.id }, score: 4 });
    expect(await saved()).toMatchObject([
      { overtureId: "made-up-1", visits: { length: 1 } },
      { overtureId: "made-up-2", visits: { length: 2 } },
    ]);
    expect(() => saveVisit({ place: { id: "gone" }, score: 10 })).toThrow("No longer");
  });

  it("gives a place saved with only a name its pin the next time, and never moves it", async () => {
    const place = { name: "Test Café", kind: "Coffee" as const };
    const position = { longitude: -2.2, latitude: 53.4 };
    saveVisit({ place, score: 8 });
    saveVisit({ place: { ...place, position }, score: 8 });
    saveVisit({ place: { ...place, position: { longitude: 0, latitude: 51 } }, score: 8 });
    expect(await saved()).toMatchObject([{ position, visits: { length: 3 } }]);
  });
});

it("names a date in few words, even just after midnight on New Year's Day", () => {
  jest.useFakeTimers({ now: new Date(2026, 0, 1, 0, 5) });
  expect(dateName("2026-01-01")).toBe("today");
  expect(dateName("2025-12-31")).toBe("yesterday");
  expect(dateName("2025-12-30", "short")).toBe("30 Dec 2025");
  // Only the month is known, so it never becomes a day, and always says the year.
  expect(dateName("2026-01")).toBe("January 2026");
  expect(dateName("2025-12", "short")).toBe("December 2025");
  jest.useRealTimers();
});

it.each([
  ["2026-03-30", "2026-03-30", "Same day"],
  // The clocks go forward on 29 March, so this day is an hour short.
  ["2026-03-30", "2026-03-29", "1 day earlier"],
  ["2026-03-30", "2026-03-17", "13 days earlier"],
  ["2026-03-30", "2026-03-16", "2 weeks earlier"],
  ["2026-03-30", "2025-12-30", "3 months earlier"],
  ["2026-03-30", "2023-03-30", "3 years earlier"],
])("from %s back to %s is %j", (later, earlier, gap) => {
  expect(gapName(later, earlier)).toBe(gap);
});

describe("lists", () => {
  const place = { name: "Test Café", kind: "Coffee" as const };
  const visit = async () => (await saved())[0]!.visits[0];
  const unsent = () => db.getAllSync("SELECT id, kind FROM unsent");

  it("puts a visit in no list unless it says so, and in each only once", async () => {
    saveVisit({ place, score: 6, visitedOn: "2026-01-01", lists: ["us", "us", "lisbon"] });
    saveVisit({ place, score: 6, visitedOn: "2026-01-02" });
    expect((await saved())[0]!.visits.map(({ lists }) => lists)).toEqual([[], ["us", "lisbon"]]);
  });

  it("keeps a visit's lists through a change, except those ticked or unticked in it", async () => {
    saveVisit({ place, score: 6, lists: ["us", "gone"] });
    const { id } = await visit();
    const change = { score: 7, removedPhotos: [], newPhotos: [] };
    changeVisit(id, change);
    expect((await visit()).lists).toEqual(["us", "gone"]);
    changeVisit(id, { ...change, addedLists: ["lisbon"], removedLists: ["us"] });
    expect((await visit()).lists).toEqual(["gone", "lisbon"]);
  });

  it("never names more lists than the account takes", async () => {
    const many = Array.from({ length: 101 }, (_, index) => `list-${index}`);
    saveVisit({ place, score: 6, lists: many });
    expect((await visit()).lists).toEqual(many.slice(1));
  });

  it("doesn't share a visit where only the place to try was shared", async () => {
    saveWant({ ...place, lists: ["us"] });
    saveVisit({ place, score: 6 });
    expect((await visit()).lists).toEqual([]);
  });

  it("puts a place to try in a list and out again, and tells the account", async () => {
    saveWant({ ...place, note: "Buns", lists: ["us"] });
    const { id } = (await wanted())[0]!;
    db.execSync("DELETE FROM unsent");
    putWantInList(id, "lisbon", true);
    expect(await wanted()).toMatchObject([{ note: "Buns", lists: ["us", "lisbon"] }]);
    expect(unsent()).toEqual([{ id: "name:test café", kind: "want" }]);
    putWantInList(id, "us", false);
    expect(await wanted()).toMatchObject([{ lists: ["lisbon"] }]);
    expect(() => putWantInList("gone", "us", true)).toThrow("No longer");
  });

  it("changes neither the lists nor what is unsent when saving fails halfway", async () => {
    saveWant({ ...place, lists: ["us"] });
    const { id } = (await wanted())[0]!;
    db.execSync("DELETE FROM unsent");
    const run = db.runSync.bind(db);
    const broken = jest.spyOn(db, "runSync").mockImplementation(((sql: string, values: never[]) => {
      if (sql.startsWith("UPDATE wants")) throw new Error("disk full");
      return run(sql, values);
    }) as never);
    expect(() => putWantInList(id, "lisbon", true)).toThrow("disk full");
    broken.mockRestore();
    reloadPlaces();
    expect(await wanted()).toMatchObject([{ lists: ["us"] }]);
    expect(unsent()).toEqual([]);
  });
});
