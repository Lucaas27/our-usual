import { fireEvent, screen } from "@testing-library/react-native";
import { renderRouter } from "expo-router/testing-library";
import { db } from "../src/db";
import { markMatches, noteAround, searchDiary } from "../src/diary-search";
import { type Entry, reloadPlaces, saveVisit, saveWant } from "../src/places";

beforeEach(() => {
  db.execSync("DELETE FROM visits; DELETE FROM wants; DELETE FROM places;");
  reloadPlaces();
  saveVisit({
    place: { name: "Test Café", kind: "Coffee" },
    score: 8,
    visitedOn: "2020-01-02",
    dishes: ["Crème brûlée"],
    people: ["Zoë"],
  });
  saveVisit({
    place: { name: "Test Pub", kind: "Pub or bar" },
    score: 6,
    visitedOn: "2020-01-03",
    dishes: ["Pie"],
    people: ["Alex"],
    note: "Better ramen next door",
  });
  saveWant({ name: "Ramen Test", kind: "Restaurant", note: "Alex’s favourite" });
});

const type = async (text: string) => {
  await fireEvent.changeText(screen.getByLabelText("Search your diary"), text);
  return screen
    .queryAllByRole("link")
    .map((row) => /Test Café|Test Pub|Ramen Test/.exec(textOf(row))?.[0]);
};
const textOf = (node: any): string =>
  typeof node === "string" ? node : node.children.map(textOf).join("");

it("finds a meal by place, dish, person, note or kind, however it's typed", async () => {
  await renderRouter("./src/app", { initialUrl: "/" });
  await fireEvent.press(await screen.findByRole("button", { name: "Search your diary" }));
  expect(await screen.findByText(/^Find a meal/)).toBeOnTheScreen();
  expect(await type("cafe")).toEqual(["Test Café"]);
  expect(await type("BRULEE")).toEqual(["Test Café"]);
  expect(await type("zoe")).toEqual(["Test Café"]);
  expect(await type(" pub ")).toEqual(["Test Pub"]);
  // Every word has to match, but not in one place or in order.
  expect(await type("alex pie")).toEqual(["Test Pub"]);
  expect(await type("zoe pie")).toEqual([]);
  expect(screen.getByText("Nothing in your diary matches “zoe pie”.")).toBeOnTheScreen();
  // Places to try come after the visits.
  expect(await type("ramen")).toEqual(["Test Pub", "Ramen Test"]);
  expect(screen.getByText("1 visit")).toBeOnTheScreen();
  expect(await type("alex's")).toEqual(["Ramen Test"]);
  await fireEvent.press(screen.getByRole("button", { name: "Clear" }));
  expect(screen.getByText(/^Find a meal/)).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole("button", { name: "Cancel" }));
  expect(screen).toHavePathname("/");
});

it("opens the place of a visit it finds", async () => {
  await renderRouter("./src/app", { initialUrl: "/search" });
  await type("pie");
  await fireEvent.press(screen.getByRole("link", { name: /Test Pub/ }));
  expect(await screen.findByText("Your visits")).toBeOnTheScreen();
});

it("marks what matched without changing how it was written", () => {
  expect(markMatches("Crème brûlée 🍮 crème", "creme")).toEqual([
    { text: "Crème", matches: true },
    { text: " brûlée 🍮 ", matches: false },
    { text: "crème", matches: true },
  ]);
  expect(markMatches("Alex’s pie", "alex's")[0]).toEqual({ text: "Alex’s", matches: true });
  expect(markMatches("Pie", " ")).toEqual([{ text: "Pie", matches: false }]);
});

it("shows the part of a long note that matched", () => {
  const long = `${"We waited a while for a table. ".repeat(4)}The ramen was worth it.`;
  expect(noteAround(long, "ramen")).toMatch(/^….{5,40}ramen was worth it\.$/);
  expect(noteAround("Short, but ramen", "ramen")).toBe("Short, but ramen");
  expect(noteAround("Ramen", "ramen")).toBe("Ramen");
  expect(noteAround("Nothing here", "ramen")).toBeUndefined();
});

it("reads what is in the diary once, however many letters are typed", () => {
  let read = 0;
  const visit = {
    id: "one",
    dishes: ["Pie"],
    dishRatings: [],
    people: [],
    get note() {
      read += 1;
      return "Better RAMEN next door";
    },
  };
  const place = { name: "Test Pub", kind: "Pub or bar" };
  const entries = [{ visit, place }] as unknown as Entry[];
  for (const typed of ["r", "ra", "ram", "rame", "ramen"]) {
    expect(searchDiary(typed, entries, []).entries).toHaveLength(1);
  }
  expect(searchDiary("noodles", entries, []).entries).toHaveLength(0);
  expect(read).toBe(1);
});

it("finds the same whatever the accents, capitals and signs", () => {
  const search = (note: string, typed: string) => {
    const entry = {
      visit: { dishes: [], dishRatings: [], people: [], note },
      place: { name: "A", kind: "Coffee" },
    };
    return searchDiary(typed, [entry] as unknown as Entry[], []).entries.length > 0;
  };
  // Typed as one letter, or as a letter and its accent.
  expect(search("CRE\u0300ME", "crème")).toBe(true);
  expect(search("İzmir köfte", "izmir kofte")).toBe(true);
  expect(search("Lovely 🍜, Priya’s idea", "🍜 priya's")).toBe(true);
  expect(search("Lovely 🍜", "🍕")).toBe(false);
});
