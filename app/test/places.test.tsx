import { renderHook } from "@testing-library/react-native";
import { db } from "../src/db";
import { dayName, reloadPlaces, saveVisit, toPence, today, usePlaces } from "../src/places";

const saved = async () => (await renderHook(() => usePlaces())).result.current;

beforeEach(() => {
  db.execSync("DELETE FROM visits; DELETE FROM places;");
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
