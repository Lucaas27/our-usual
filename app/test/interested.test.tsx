import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import * as Apple from "expo-apple-authentication";
import { renderRouter } from "expo-router/testing-library";
import { signIn } from "../src/account";
import { hidePerson, readListContent, refreshListContent, refreshLists } from "../src/lists";
import { signOutAndClear } from "../src/sync";

jest.mock("expo-crypto", () => jest.requireActual("node:crypto"));

const done = () => new Response(null, { status: 204 });
const names = { alex: "Alex", sam: "Sam", mina: "Mina" };
let people: (keyof typeof names)[];
let audience: string;
let entries: ReturnType<typeof entry>[];
let hasSignal: boolean;
let asked: string[];

const entry = (personId: string, name: string, interested?: string[], kind = "want") => ({
  id: kind === "want" ? `place:${name}` : "v1",
  personId,
  addedAt: 5,
  kind,
  body: {
    place: { name, kind: "Restaurant", overtureId: name },
    ...(kind === "visit" && { visitedOn: "2026-12-01", score: 8, dishes: [], photos: [] }),
  },
  comments: [],
  reactions: [],
  interested,
});

beforeEach(async () => {
  people = ["alex", "sam"];
  audience = "people";
  entries = [];
  hasSignal = true;
  asked = [];
  jest.spyOn(globalThis, "fetch").mockImplementation(async (address, options) => {
    const path = decodeURIComponent(String(address).replace(/^https:\/\/[^/]+/, ""));
    const method = options?.method ?? "GET";
    if (path === "/sign-in/code") return Response.json({ code: "one-time" });
    if (path === "/sign-in") {
      const profile = { id: "alex", name: "Alex", photo: null, signIns: ["apple"] };
      return Response.json({ key: "secret-key", profile });
    }
    if (path === "/sign-out" || path.endsWith("/seen")) return done();
    if (path === "/lists") {
      const all = people.map((id) => ({ id, name: names[id], photo: null, joined: true }));
      const list = { id: "us", name: "Us", audience, ownerId: "alex", news: 0, people: all };
      return Response.json({ lists: [list], invitations: [] });
    }
    if (path === "/lists/us/entries") return Response.json({ entries, more: false, asOf: 900 });
    if (!hasSignal) throw new Error("no signal");
    const [, personId, id] = /people\/(\w+)\/entries\/(.+)\/interested$/.exec(path) ?? [];
    if (!id) throw new Error("no signal");
    asked.push(`${method} ${personId} ${id}`);
    entries = entries.map((one) => {
      if (one.id !== id || one.personId !== personId) return one;
      const others = (one.interested ?? []).filter((who) => who !== "alex");
      return { ...one, interested: method === "PUT" ? [...others, "alex"] : others };
    });
    return done();
  });
  jest.mocked(Apple.signInAsync).mockResolvedValue({ identityToken: "token" } as never);
  await act(async () => void (await signIn("apple")));
});
afterEach(async () => {
  await act(signOutAndClear);
  jest.restoreAllMocks();
});

const open = async (initialUrl = "/list/us") => {
  const overrides = { "share/[id]": () => null, lists: () => null };
  await renderRouter({ appDir: "./src/app", overrides }, { initialUrl });
};
const openWants = async () => {
  await open();
  await screen.findByRole("tab", { name: "Want to try" });
  await fireEvent.press(screen.getByRole("tab", { name: "Want to try" }));
};
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const press = async (name: string | RegExp) =>
  fireEvent.press(await screen.findByRole("button", { name }));

it("finds the places two people would both go to, one tap at a time", async () => {
  entries = [entry("sam", "Noodle Arch", ["sam"]), entry("alex", "Copper Loaf", [])];
  await openWants();
  await press("Both interested, 0");
  expect(screen.getByText(/^Nothing you’re both interested in yet/)).toBeOnTheScreen();
  await press("All");
  expect(button("Interested, Noodle Arch")).not.toBeSelected();
  expect(screen.getByText("Sam is interested")).toBeOnTheScreen();
  await press("Interested, Noodle Arch");
  await waitFor(() => expect(button("Both interested, 1")).toBeOnTheScreen());
  expect(button("Interested, Noodle Arch")).toBeSelected();
  expect(
    button("Noodle Arch, Restaurant, Sam wants to try it, You’re both interested"),
  ).toBeOnTheScreen();
  await press("Both interested, 1");
  expect(screen.queryByText("Copper Loaf")).toBeNull();
  await press("Interested, Noodle Arch");
  await waitFor(() => expect(screen.queryByText("Noodle Arch")).toBeNull());
  expect(asked).toEqual(["PUT sam place:Noodle Arch", "DELETE sam place:Noodle Arch"]);
});

it("says so when there's no signal, and leaves it as it was", async () => {
  entries = [entry("sam", "Noodle Arch", [])];
  await openWants();
  hasSignal = false;
  await press("Interested, Noodle Arch");
  expect(await screen.findByRole("alert")).toHaveTextContent(/no connection/);
  expect(button("Interested, Noodle Arch")).not.toBeSelected();
});

it("shows how many of a group, and takes it back from everywhere it was said", async () => {
  people = ["alex", "sam", "mina"];
  entries = [
    entry("sam", "Noodle Arch", ["alex", "mina"]),
    entry("alex", "Noodle Arch", ["alex"]),
    entry("sam", "Copper Loaf", []),
  ];
  await openWants();
  await press("Interested, 1");
  expect(screen.getByText("2 of 3 interested: Mina and you")).toBeOnTheScreen();
  await press("Interested, Noodle Arch");
  expect(await screen.findByText("1 of 3 interested: Mina")).toBeOnTheScreen();
  await waitFor(() => expect(asked).toHaveLength(2));
  await waitFor(() => expect(button("Interested, Noodle Arch")).not.toBeSelected());
  // Their own is the one it is said about.
  await press("Interested, Noodle Arch");
  await waitFor(() => expect(asked.at(-1)).toBe("PUT alex place:Noodle Arch"));
});

it("is on the place's own page", async () => {
  entries = [entry("sam", "Noodle Arch", ["sam"])];
  await open(`/list/us/place/${encodeURIComponent("place:Noodle Arch")}`);
  await press("Interested");
  expect(await screen.findByText("You’re both interested")).toBeOnTheScreen();
  await waitFor(() => expect(button("Interested")).toBeSelected());
});

it("goes once someone has been", async () => {
  entries = [
    entry("sam", "Copper Loaf", undefined, "visit"),
    entry("alex", "Copper Loaf", ["sam"]),
  ];
  await open(`/list/us/place/${encodeURIComponent("place:Copper Loaf")}`);
  expect(await screen.findByRole("button", { name: "I’ve been too" })).toBeOnTheScreen();
  expect(screen.queryByRole("button", { name: "Interested" })).toBeNull();
});

it("isn't offered with nobody to decide with", async () => {
  audience = "me";
  entries = [entry("alex", "Noodle Arch", [])];
  await openWants();
  expect(await screen.findByText("Noodle Arch")).toBeOnTheScreen();
  expect(screen.queryByRole("button", { name: /interested/i })).toBeNull();
});

it("forgets someone who was blocked", async () => {
  entries = [entry("alex", "Noodle Arch", ["alex", "sam"])];
  await act(refreshLists);
  await act(() => refreshListContent("us"));
  await act(async () => hidePerson("sam"));
  expect(readListContent("us")?.entries[0]?.interested).toEqual(["alex"]);
});
