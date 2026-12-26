import { act, fireEvent, screen } from "@testing-library/react-native";
import * as Apple from "expo-apple-authentication";
import { router } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import { Alert } from "react-native";
import { signIn } from "../src/account";
import { db } from "../src/db";
import { refreshListContent, refreshLists } from "../src/lists";
import { reloadPlaces, saveVisit, saveWant } from "../src/places";
import { readRecords } from "../src/records";
import { signOutAndClear } from "../src/sync";

const open = (initialUrl: string) => renderRouter("./src/app", { initialUrl });
const press = async (name: string) => fireEvent.press(await screen.findByRole("button", { name }));
const box = (name: RegExp) => screen.getByRole("checkbox", { name });
const boxes = () => screen.queryAllByRole("checkbox");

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
const mine = list("mine", "Flat whites", { audience: "me", people: [member("alex", "Alex")] });
const cafe = {
  name: "Test Café",
  kind: "Coffee" as const,
  overtureId: "made-up-1",
  address: "1 Example St",
  position: { longitude: -2.24, latitude: 53.48 },
};
const visitOf = (id: string, place: object) => ({
  id,
  personId: "sam",
  addedAt: 5,
  kind: "visit",
  body: { place, visitedOn: "2026-12-20", score: 3, dishes: ["Miso"], photos: ["p.jpg"] },
  comments: [],
  reactions: [],
});

/** What the server has. Without signal, only what the phone kept is left. */
let lists: object[];
let entries: object[];
let isDown: boolean;

beforeEach(() => {
  db.execSync("DELETE FROM visits; DELETE FROM wants; DELETE FROM places;");
  reloadPlaces();
  lists = [us, mine];
  entries = [];
  isDown = false;
  jest.spyOn(globalThis, "fetch").mockImplementation(async (address) => {
    if (isDown) throw new Error("no signal");
    const path = String(address).replace(/^https:\/\/[^/]+/, "");
    if (path === "/sign-in/code") return Response.json({ code: "one-time" });
    if (path === "/lists") return Response.json({ lists, invitations: [] });
    if (path === "/lists/us/entries") return Response.json({ entries, more: false, asOf: 9 });
    const profile = { id: "alex", name: "Alex", photo: null, signIns: ["apple"] };
    if (path === "/me") return Response.json(profile);
    if (path === "/sign-in") return Response.json({ key: "secret-key", profile });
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
const savedVisits = () => readRecords().visits;
const savedWants = () => readRecords().wants;

describe("a visit", () => {
  const openNew = async () => {
    saveVisit({ place: cafe, score: 6, visitedOn: "2020-01-01" });
    const { id } = readRecords().places[0]!;
    await open(`/log?placeId=${id}`);
    await press("8");
  };

  it("offers no lists without an account", async () => {
    await openNew();
    expect(screen.queryByText("Put it in a list")).toBeNull();
    expect(boxes()).toEqual([]);
  });

  it("offers nothing to someone without lists", async () => {
    lists = [];
    await signedIn();
    await openNew();
    expect(screen.queryByText("Put it in a list")).toBeNull();
  });

  it("ticks none, and says who sees what", async () => {
    await signedIn();
    await openNew();
    expect(boxes()).toHaveLength(2);
    // Someone who was only asked isn't in it yet.
    expect(box(/^Us, With Sam$/)).not.toBeChecked();
    expect(box(/^Flat whites, Only you$/)).not.toBeChecked();
    expect(
      screen.getByText(/Never the price, who was there or how you rated a dish/),
    ).toBeOnTheScreen();
    await press("Save visit");
    expect(savedVisits().map(({ lists: ids }) => ids)).toEqual([[], []]);
  });

  it("goes in the lists that are ticked, without signal too", async () => {
    await signedIn();
    isDown = true;
    await openNew();
    await fireEvent.press(box(/^Us/));
    await fireEvent.press(box(/^Flat whites/));
    await fireEvent.press(box(/^Flat whites/));
    expect(box(/^Us/)).toBeChecked();
    await press("Save visit");
    expect(savedVisits().map(({ lists: ids }) => ids)).toEqual([[], ["us"]]);
  });

  it("shares the note only when it is switched on, and stops when it leaves its lists", async () => {
    await signedIn();
    await openNew();
    const share = () => screen.queryByRole("switch", { name: "Share this note" });
    await fireEvent.changeText(screen.getByLabelText("Note for future me"), "Sit by the window");
    expect(share()).toBeNull();
    await fireEvent.press(box(/^Us/));
    expect(share()).not.toBeChecked();
    expect(screen.getByText("Only you can read it")).toBeOnTheScreen();
    await fireEvent(share()!, "valueChange", true);
    expect(screen.getByText("People in these lists can read it")).toBeOnTheScreen();
    await press("Save visit");
    const { id } = savedVisits()[1]!;
    const isShared = () => savedVisits()[1]!.noteShared ?? false;
    expect(isShared()).toBe(true);

    await act(async () => router.push(`/visit/${id}`));
    expect(share()).toBeChecked();
    await press("Save changes");
    expect(isShared()).toBe(true);

    await act(async () => router.push(`/visit/${id}`));
    await fireEvent.press(box(/^Us/));
    expect(share()).toBeNull();
    await press("Save changes");
    expect(isShared()).toBe(false);
  });

  it("keeps a note private unless someone says otherwise", async () => {
    await signedIn();
    await openNew();
    await fireEvent.press(box(/^Us/));
    // Without a note there is nothing to share.
    expect(screen.queryByRole("switch")).toBeNull();
    await fireEvent.changeText(screen.getByLabelText("Note for future me"), "Too loud");
    await press("Save visit");
    expect(savedVisits()[1]).toMatchObject({ note: "Too loud", lists: ["us"] });
    expect(savedVisits()[1]!.noteShared).toBeUndefined();
  });

  it("doesn't go in a list that went while the form was open", async () => {
    await signedIn();
    await openNew();
    await fireEvent.press(box(/^Us/));
    lists = [mine];
    await act(refreshLists);
    await press("Save visit");
    expect(savedVisits().map(({ lists: ids }) => ids)).toEqual([[], []]);
  });

  it("starts an edit from what it is in, and leaves a list it can't show alone", async () => {
    await signedIn();
    saveVisit({ place: cafe, score: 6, lists: ["left-long-ago", "us"] });
    await open(`/visit/${savedVisits()[0]!.id}`);
    expect(await screen.findByRole("checkbox", { name: /^Us/ })).toBeChecked();
    expect(boxes()).toHaveLength(2);
    await fireEvent.press(box(/^Us/));
    await fireEvent.press(box(/^Flat whites/));
    await press("Save changes");
    expect(savedVisits()[0]!.lists).toEqual(["left-long-ago", "mine"]);
  });

  it("keeps its lists when it is changed after the account signed the phone out", async () => {
    saveVisit({ place: cafe, score: 6, lists: ["us"] });
    await open(`/visit/${savedVisits()[0]!.id}`);
    await press("6.5");
    await press("Save changes");
    expect(savedVisits()).toMatchObject([{ score: 6.5, lists: ["us"] }]);
  });
});

describe("with many lists", () => {
  const many = (count: number) =>
    Array.from({ length: count }, (_, index) =>
      list(`l${index}`, `List ${String.fromCharCode(65 + index)}`),
    );
  const names = () => boxes().map((one) => one.props.accessibilityLabel.split(",")[0]);
  const openForm = async () => {
    await signedIn();
    saveVisit({ place: cafe, score: 6, visitedOn: "2020-01-01", lists: ["l6"] });
    saveVisit({ place: cafe, score: 6, visitedOn: "2020-02-01", lists: ["l4"] });
    await open("/log?listId=l5");
    await press("Add a place by hand");
    await fireEvent.changeText(screen.getByLabelText("Name of the place"), "Test Bakery");
    await press("Bakery");
    await press("Next");
  };

  it("shows them all up to five", async () => {
    lists = many(5);
    await openForm();
    expect(boxes()).toHaveLength(5);
    expect(screen.queryByRole("button", { name: /^All \d+ lists$/ })).toBeNull();
  });

  it("shows the ticked one and those used last, and keeps a row that is unticked", async () => {
    lists = many(8);
    await openForm();
    expect(names()).toEqual(["List F", "List E", "List G"]);
    await fireEvent.press(box(/^List F/));
    expect(names()).toEqual(["List F", "List E", "List G"]);
    expect(box(/^List F/)).not.toBeChecked();
  });

  it("finds any of them in a sheet, and then shows what was ticked there", async () => {
    lists = [...many(8), list("work", "Lunch near work", { people: [member("priya", "Priya")] })];
    await openForm();
    await press("All 9 lists");
    for (const title of ["Ticked", "Used lately", "All lists"]) {
      expect(screen.getByRole("header", { name: title })).toBeOnTheScreen();
    }
    const find = (text: string) => fireEvent.changeText(screen.getByLabelText("Find a list"), text);
    await find("nothing like it");
    expect(screen.getByText("No list or person called “nothing like it”.")).toBeOnTheScreen();
    await find("priya");
    await fireEvent.press(box(/^Lunch near work/));
    await find("list h");
    await fireEvent.press(box(/^List H/));
    await press("Done");
    expect(names().sort()).toEqual(["List F", "List H", "Lunch near work"]);
    await press("8");
    await press("Save visit");
    expect(savedVisits().at(-1)!.lists).toEqual(["l5", "work", "l7"]);
  });
});

describe("starting from a list", () => {
  const byHand = async (name: string) => {
    await press("Add a place by hand");
    await fireEvent.changeText(screen.getByLabelText("Name of the place"), name);
    await press("Bakery");
  };

  it("ticks that list and no other", async () => {
    await signedIn();
    await open("/log?listId=us");
    await byHand("Test Bakery");
    await press("Next");
    expect(box(/^Us/)).toBeChecked();
    expect(box(/^Flat whites/)).not.toBeChecked();
    await press("8");
    await press("Save visit");
    expect(savedVisits()).toMatchObject([{ lists: ["us"] }]);
  });

  it("shares nothing in a list that it can't show", async () => {
    await signedIn();
    await open("/log?listId=not-yours");
    await byHand("Test Bakery");
    await press("Next");
    await press("8");
    await press("Save visit");
    expect(savedVisits()).toMatchObject([{ lists: [] }]);
  });

  it("starts at the place of someone's visit, and takes nothing else from it", async () => {
    entries = [visitOf("other", { name: "Test Pub", kind: "Pub or bar" }), visitOf("v", cafe)];
    await signedIn();
    await act(() => refreshListContent("us"));
    await open("/log?listId=us&from=sam&entry=v");
    expect(await screen.findByText("1 Example St")).toBeOnTheScreen();
    expect(box(/^Us/)).toBeChecked();
    expect(screen.getByRole("button", { name: "Pick a score to save" })).toBeOnTheScreen();
    await press("8");
    await press("Save visit");
    expect(readRecords().places).toMatchObject([cafe]);
    expect(savedVisits()).toMatchObject([{ score: 8, dishes: [], photos: [], lists: ["us"] }]);
  });

  it("uses the place already in the diary, with its own name", async () => {
    entries = [visitOf("v", { ...cafe, name: "Test Café and Bar" })];
    await signedIn();
    await act(() => refreshListContent("us"));
    saveVisit({ place: cafe, score: 6, visitedOn: "2020-01-01" });
    await open("/log?listId=us&from=sam&entry=v");
    expect(await screen.findByText("Test Café")).toBeOnTheScreen();
    await press("8");
    await press("Save visit");
    expect(readRecords().places).toMatchObject([{ name: "Test Café" }]);
    expect(savedVisits().map(({ lists: ids }) => ids)).toEqual([[], ["us"]]);
  });

  it("finds a place to try by its name, whatever is in it", async () => {
    const id = "name:50% off/café & bar";
    const place = { name: "50% off/café & bar", kind: "Coffee" };
    entries = [{ ...visitOf(id, place), kind: "want", body: { place } }];
    await signedIn();
    await act(() => refreshListContent("us"));
    await open(`/log?listId=us&from=sam&entry=${encodeURIComponent(id)}`);
    expect(await screen.findByText(place.name)).toBeOnTheScreen();
  });

  it("asks for the place when that visit isn't there any more", async () => {
    await signedIn();
    await open("/log?listId=us&from=sam&entry=gone");
    expect(await screen.findByLabelText("Where did you go?")).toBeOnTheScreen();
  });

  it("puts a place to try in it", async () => {
    await signedIn();
    await open("/want?listId=us");
    await byHand("Test Bakery");
    expect(box(/^Us/)).toBeChecked();
    expect(screen.getByText(/People in a list see the place\. Never your note/)).toBeOnTheScreen();
    await press("Save place");
    expect(savedWants()).toMatchObject([{ lists: ["us"] }]);
  });

  it("says how to share a place that is already on a list of yours", async () => {
    await signedIn();
    saveWant({ name: "Test Bakery", kind: "Bakery" });
    await open("/want?listId=us");
    await press("Add a place by hand");
    await fireEvent.changeText(screen.getByLabelText("Name of the place"), "Test Bakery");
    expect(screen.getByText(/Open it there to put it in a list/)).toBeOnTheScreen();
  });
});

describe("a place to try", () => {
  it("is in no list unless one is ticked", async () => {
    await signedIn();
    await open("/want");
    expect(await screen.findByRole("checkbox", { name: /^Us/ })).not.toBeChecked();
    await press("Add a place by hand");
    await fireEvent.changeText(screen.getByLabelText("Name of the place"), "Test Bakery");
    await press("Bakery");
    await press("Save place");
    expect(savedWants()).toMatchObject([{ lists: [] }]);
  });

  it("goes in and out of a list from its own page, and says when it didn't", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    await signedIn();
    saveWant(cafe);
    await open(`/place/${readRecords().places[0]!.id}`);
    expect(await screen.findByRole("checkbox", { name: /^Us/ })).not.toBeChecked();
    await fireEvent.press(box(/^Us/));
    expect(box(/^Us/)).toBeChecked();
    expect(savedWants()).toMatchObject([{ lists: ["us"] }]);
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    const broken = jest.spyOn(db, "withTransactionSync").mockImplementation(() => {
      throw new Error("disk full");
    });
    await fireEvent.press(box(/^Us/));
    broken.mockRestore();
    expect(alert).toHaveBeenCalledWith("That didn’t work", expect.any(String));
    expect(box(/^Us/)).toBeChecked();
  });

  it("isn't ticked any more once it is a visit", async () => {
    await signedIn();
    saveWant({ ...cafe, lists: ["us"] });
    await open(`/log?placeId=${readRecords().places[0]!.id}`);
    expect(await screen.findByRole("checkbox", { name: /^Us/ })).not.toBeChecked();
    await press("8");
    await press("Save visit");
    expect(savedWants()).toEqual([]);
    expect(savedVisits()).toMatchObject([{ lists: [] }]);
  });
});

it("takes no more than 500 of one person's in a list", async () => {
  await signedIn();
  saveVisit({ place: cafe, score: 8 });
  const placeId = readRecords().places[0]!.id;
  const fill = (count: number) =>
    db.runSync(
      `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${count})
       INSERT INTO visits (id, place_id, visited_on, score, lists, changed_at)
       SELECT 'full-' || i, ?, '2026-12-01', 5, '["us"]', 1 FROM n`,
      [placeId],
    );
  fill(500);
  reloadPlaces();
  await open(`/log?placeId=${placeId}`);
  await press("8");
  const full = await screen.findByRole("checkbox", { name: "Us, Full. You can add up to 500." });
  expect(full).toBeDisabled();
  expect(box(/^Flat whites/)).toBeEnabled();
});
