import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import * as Apple from "expo-apple-authentication";
import { renderRouter } from "expo-router/testing-library";
import { signIn } from "../src/account";
import { closestTo, compareTastes } from "../src/compare-tastes";
import { db } from "../src/db";
import { groupPlaces } from "../src/list-places";
import type { SharedEntry } from "../src/lists";
import { reloadPlaces, saveVisit } from "../src/places";
import { signOutAndClear } from "../src/sync";

jest.mock("expo-crypto", () => jest.requireActual("node:crypto"));

const names = { alex: "Alex", sam: "Sam", mina: "Mina" };
type Id = keyof typeof names;
let made = 0;
const entry = (personId: Id, name: string, score?: number): SharedEntry => {
  made += 1;
  return {
    id: `e${made}`,
    personId,
    addedAt: made,
    place: { name, kind: "Restaurant", overtureId: name },
    visit:
      score === undefined
        ? undefined
        : { visitedOn: "2026-12-01", score, dishes: [], photos: [], note: undefined },
    comments: [],
    reactions: [],
  };
};
const both = (name: string, alex: number, sam: number) => [
  entry("alex", name, alex),
  entry("sam", name, sam),
];
const placeNames = (rows: { place: { place: { name: string } } }[]) =>
  rows.map(({ place }) => place.place.name);

describe("the sums", () => {
  it("agrees within a point, and names the three biggest gaps", () => {
    const places = groupPlaces([
      ...both("Same", 8, 8),
      // As shown, exactly one point. In a computer's sums it is a little more.
      ...both("Edge", 8.3, 7.3),
      ...both("Just over", 8, 6.9),
      ...both("Wide", 9, 3),
      ...both("Wider", 2, 9),
      ...both("Middle", 7, 5),
    ]);
    const { shared, agreed, disagreements } = compareTastes(places, "alex", "sam");
    expect([shared, agreed]).toEqual([6, 2]);
    expect(placeNames(disagreements)).toEqual(["Wider", "Wide", "Middle"]);
    expect(disagreements[0]).toMatchObject({ mine: 2, theirs: 9, gap: 7 });
  });

  it("counts someone who went often once, by their average", () => {
    const places = groupPlaces([...both("Often", 4, 8), entry("alex", "Often", 10)]);
    expect(compareTastes(places, "alex", "sam")).toMatchObject({ shared: 1, agreed: 1 });
  });

  it("offers only what the other loved, was scored, and isn't reviewed yet, the best first", () => {
    const places = groupPlaces([
      entry("sam", "Good", 8),
      entry("sam", "Best", 9.5),
      entry("sam", "Fine", 7.9),
      entry("mina", "Mina's", 10),
      entry("sam", "Wish"),
      entry("alex", "Wanted"),
      entry("sam", "Wanted", 9),
      ...both("Known", 8, 10),
    ]);
    expect(placeNames(compareTastes(places, "alex", "sam").loved)).toEqual([
      "Best",
      "Wanted",
      "Good",
    ]);
  });

  it("starts from whoever has the most in common", () => {
    const places = groupPlaces([...both("One", 8, 8), entry("mina", "Two", 8)]);
    expect(closestTo(places, "alex", ["mina", "sam"])).toBe("sam");
    expect(closestTo(places, "alex", ["mina"])).toBe("mina");
    expect(closestTo(places, "alex", [])).toBeUndefined();
  });
});

describe("the screen", () => {
  let people: Id[];
  let entries: SharedEntry[];

  beforeEach(async () => {
    db.execSync("DELETE FROM visits; DELETE FROM wants; DELETE FROM places; DELETE FROM unsent;");
    reloadPlaces();
    people = ["alex", "sam"];
    entries = [];
    jest.spyOn(globalThis, "fetch").mockImplementation(async (address) => {
      const path = String(address).replace(/^https:\/\/[^/]+/, "");
      if (path === "/sign-in/code") return Response.json({ code: "one-time" });
      if (path === "/sign-in") {
        const profile = { id: "alex", name: "Alex", photo: null, signIns: ["apple"] };
        return Response.json({ key: "secret-key", profile });
      }
      if (path === "/lists") {
        const all = people.map((id) => ({ id, name: names[id], photo: null, joined: true }));
        const list = { id: "us", name: "Us", audience: "people", ownerId: "alex", news: 0 };
        return Response.json({ lists: [{ ...list, people: all }], invitations: [] });
      }
      if (path === "/lists/us/entries") {
        const sent = entries.map(({ place, visit, ...one }) => ({
          ...one,
          kind: visit ? "visit" : "want",
          body: { place, ...visit },
        }));
        return Response.json({ entries: sent, more: false, asOf: 900 });
      }
      if (path === "/sign-out" || path.endsWith("/seen"))
        return new Response(null, { status: 204 });
      throw new Error("no signal");
    });
    jest.mocked(Apple.signInAsync).mockResolvedValue({ identityToken: "token" } as never);
    await act(async () => void (await signIn("apple")));
  });
  afterEach(async () => {
    await act(signOutAndClear);
    jest.restoreAllMocks();
  });

  const open = async (initialUrl = "/list/us/compare") => {
    const overrides = { "share/[id]": () => null, lists: () => null };
    await renderRouter({ appDir: "./src/app", overrides }, { initialUrl });
  };

  it("shows how often two agree, says what that means, and leads to the place", async () => {
    entries = [
      ...both("Same", 8, 8.5),
      ...both("Near", 7, 7),
      ...both("Wide", 9, 3),
      entry("sam", "Best", 9.5),
    ];
    await open("/list/us");
    await fireEvent.press(await screen.findByRole("button", { name: "How your tastes compare" }));
    expect(screen).toHavePathname("/list/us/compare");
    expect(await screen.findByText("You and Sam agree on 2 of 3 places")).toBeOnTheScreen();
    expect(screen.getByText(/scores are no more than 1 point apart/)).toBeOnTheScreen();
    await fireEvent.press(
      screen.getByRole("button", {
        name: "Wide, Restaurant, Your score, 9 out of 10, Sam’s score, 3 out of 10",
      }),
    );
    expect(screen).toHavePathname("/list/us/place/place:Wide");
  });

  it("saves a place they loved to Want to try", async () => {
    entries = [entry("sam", "Best", 9.5)];
    await open();
    expect(
      await screen.findByRole("header", { name: "Places Sam loved that you haven’t tried" }),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: "Want to try Best" }));
    expect(await screen.findByText("On your want to try list")).toBeOnTheScreen();
  });

  it("never uses a visit from outside the list, and says when there are too few", async () => {
    await act(async () =>
      saveVisit({
        place: { name: "Best", kind: "Restaurant", overtureId: "Best" },
        visitedOn: "2026-12-01",
        score: 2,
        dishes: [],
        people: [],
        photos: [],
        lists: [],
      }),
    );
    entries = [...both("Same", 8, 8), ...both("Near", 7, 7), entry("sam", "Best", 9.5)];
    await open();
    expect(await screen.findByText("Not enough places yet")).toBeOnTheScreen();
    expect(
      screen.getByText(
        "You and Sam have both reviewed 2 places in this list. You need at least 3 to compare.",
      ),
    ).toBeOnTheScreen();
    expect(screen.queryByText("Biggest disagreements")).toBeNull();
    // It isn't offered again to someone whose own diary has it.
    expect(screen.getByText("You’ve been")).toBeOnTheScreen();
  });

  it("lets someone in a group choose whom to compare with", async () => {
    people = ["alex", "mina", "sam"];
    entries = [
      ...both("One", 8, 8),
      ...both("Two", 8, 8),
      ...both("Three", 8, 8),
      entry("mina", "One", 2),
    ];
    await open();
    expect(await screen.findByText("You and Sam agree on 3 of 3 places")).toBeOnTheScreen();
    expect(screen.getByText("None. You agree on every place.")).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Sam" })).toBeSelected();
    await fireEvent.press(screen.getByRole("button", { name: "Mina" }));
    await waitFor(() =>
      expect(screen.getByText(/^You and Mina have both reviewed 1 place in/)).toBeOnTheScreen(),
    );
  });
});
