import { act, fireEvent, screen } from "@testing-library/react-native";
import * as Apple from "expo-apple-authentication";
import { renderRouter } from "expo-router/testing-library";
import { signIn } from "../src/account";
import { db } from "../src/db";
import { refreshListContent, refreshLists } from "../src/lists";
import { reloadPlaces, saveVisit } from "../src/places";
import { readRecords } from "../src/records";
import { signOutAndClear } from "../src/sync";

const press = async (name: string) => fireEvent.press(await screen.findByRole("button", { name }));
/** What the buttons for dishes say, in order. */
const chips = () =>
  screen
    .queryAllByRole("button", { name: /^(Add|Remove) (?!a dish|photos|people)/ })
    .map(({ props }) => props.accessibilityLabel);

const member = (id: string, name: string | null, joined = true) => ({
  id,
  name,
  photo: null,
  joined,
});
const list = (id: string, name: string, more: object = {}) => ({
  id,
  name,
  audience: "people",
  ownerId: "alex",
  news: 0,
  people: [member("alex", "Alex"), member("sam", "Sam"), member("jo", "Jo", false)],
  ...more,
});
const us = list("us", "Us");
const cafe = {
  name: "Test Café",
  kind: "Coffee" as const,
  overtureId: "made-up-1",
  address: "1 Example St",
  position: { longitude: -2.24, latitude: 53.48 },
};
const visitOf = (id: string, personId: string, dishes: string[], place: object = cafe) => ({
  id,
  personId,
  addedAt: 5,
  kind: "visit",
  body: { place, visitedOn: "2026-12-20", score: 3, dishes, photos: [] },
  comments: [],
  reactions: [],
});

/** What the server has. */
let lists: object[];
let entries: object[];
let inPublic: unknown;
let asked: string[];
let isDown: boolean;

beforeEach(() => {
  db.execSync("DELETE FROM visits; DELETE FROM wants; DELETE FROM places;");
  reloadPlaces();
  lists = [us];
  entries = [];
  isDown = false;
  inPublic = [];
  asked = [];
  jest.spyOn(globalThis, "fetch").mockImplementation(async (address, options) => {
    if (isDown) throw new Error("no signal");
    const path = String(address).replace(/^https:\/\/[^/]+/, "");
    if (path === "/sign-in/code") return Response.json({ code: "one-time" });
    if (path === "/lists") return Response.json({ lists, invitations: [] });
    if (path === "/lists/us/entries") return Response.json({ entries, more: false, asOf: 9 });
    const profile = { id: "alex", name: "Alex", photo: null, signIns: ["apple"] };
    if (path === "/me") return Response.json(profile);
    if (path === "/sign-in") return Response.json({ key: "secret-key", profile });
    if (path === "/public/dishes") {
      asked.push(String(options?.body));
      return Response.json({ dishes: inPublic });
    }
    if (path === "/sign-out") return new Response(null, { status: 204 });
    throw new Error("no signal");
  });
});
afterEach(async () => {
  await act(signOutAndClear);
  jest.restoreAllMocks();
});

async function signedIn() {
  jest.mocked(Apple.signInAsync).mockResolvedValue({ identityToken: "token" } as never);
  await act(async () => void (await signIn("apple")));
  await act(refreshLists);
}
const logAgain = async () => {
  const { id } = readRecords().places[0]!;
  await renderRouter("./src/app", { initialUrl: `/log?placeId=${id}` });
  await act(async () => undefined);
};
const had = (dishes: string[], visitedOn: string) =>
  saveVisit({ place: cafe, score: 6, visitedOn, dishes });
const lastDishes = () => readRecords().visits.map(({ dishes }) => dishes);

it("offers what you had there before, the most often first, without an account", async () => {
  had(["Tea"], "2020-01-01");
  had(["Cake", "Scone", "Toast", "Pie"], "2020-01-02");
  had(["tea"], "2020-01-03");
  await logAgain();
  // Four fit on the form. The sheet has them all.
  expect(chips()).toHaveLength(4);
  expect(chips()[0]).toBe("Add tea");
  await press("Add tea");
  await press("Add without rating");
  expect(chips()).toContain("Remove tea");
  await press("Add a dish");
  expect(screen.getByText("You’ve had here")).toBeOnTheScreen();
  expect(screen.queryByText("From your lists and public lists")).toBeNull();
  expect(screen.getByRole("button", { name: "tea, 2 times, not rated" })).toBeOnTheScreen();
  expect(asked).toEqual([]);
  await press("Done");
  await press("8");
  await press("Save visit");
  expect(lastDishes()).toContainEqual(["tea"]);
});

it("passes over anything from public lists that isn't a dish", async () => {
  had(["Tea"], "2020-01-01");
  await signedIn();
  inPublic = [
    { name: "x".repeat(101), people: 3 },
    { name: 7, people: 3 },
    { name: "Cake" },
    null,
    { name: "Gyoza", people: 1 },
  ];
  await logAgain();
  expect(chips()).toEqual(["Add Tea", "Add Gyoza"]);
  inPublic = "none";
  await logAgain();
  expect(chips()).toEqual(["Add Tea"]);
});

it("offers what people in your lists and in public lists had, each once", async () => {
  had(["Tea"], "2020-01-01");
  entries = [
    visitOf("a", "sam", ["Miso", "Tea"]),
    visitOf("b", "sam", ["miso"]),
    visitOf("c", "jo", ["Miso"]),
    visitOf("d", "alex", ["My own"]),
    visitOf("e", "sam", ["Elsewhere"], { ...cafe, overtureId: "made-up-2" }),
  ];
  inPublic = [
    { name: "Gyoza", people: 3 },
    { name: "Miso", people: 1 },
    { name: "tea", people: 9 },
  ];
  await signedIn();
  await act(() => refreshListContent("us"));
  await logAgain();
  expect(asked).toEqual([JSON.stringify({ place: "made-up-1" })]);
  expect(chips()).toEqual(["Add Tea", "Add Gyoza", "Add Miso"]);
  await press("Add a dish");
  await press("Add Miso, 2 people");
  await press("OK");
  expect(screen.getByRole("button", { name: "Add Gyoza, 3 people" })).not.toBeSelected();
  expect(screen.getByRole("button", { name: "Miso, 2 people, OK" })).toBeOnTheScreen();
});

it("still offers what the phone knows without signal", async () => {
  had(["Tea"], "2020-01-01");
  entries = [visitOf("a", "sam", ["Miso"])];
  await signedIn();
  await act(() => refreshListContent("us"));
  isDown = true;
  await logAgain();
  expect(chips()).toEqual(["Add Tea", "Add Miso"]);
});

it("finds a dish by typing part of it, or adds what was typed", async () => {
  had(["Flat white", "Cake"], "2020-01-01");
  await logAgain();
  await press("Add a dish");
  const box = screen.getByLabelText("Dish");
  await fireEvent.changeText(box, "whi");
  expect(screen.queryAllByRole("button", { name: "Add Cake" })).toHaveLength(1);
  expect(screen.getAllByRole("button", { name: "Add Flat white" })).toHaveLength(2);
  await fireEvent.changeText(box, "White tea ");
  await press("Add “White tea”");
  // Nothing is added until there is an answer, and what was typed isn't lost.
  await fireEvent.press(
    screen.getAllByRole("button", { name: "Close", includeHiddenElements: true }).at(-1)!,
  );
  expect(box.props.value).toBe("White tea ");
  await press("Add “White tea”");
  await press("Add without rating");
  expect(box.props.value).toBe("");
  expect(screen.getByText("Added by you")).toBeOnTheScreen();
  await press("Done");
  expect(chips()).toEqual(["Remove White tea", "Add Flat white", "Add Cake"]);
});
