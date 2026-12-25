import { act, fireEvent, screen } from "@testing-library/react-native";
import * as Apple from "expo-apple-authentication";
import { renderRouter } from "expo-router/testing-library";
import { Linking } from "react-native";
import { signIn } from "../src/account";
import { db } from "../src/db";
import { changeVisit, saveVisit } from "../src/places";
import { readRecords } from "../src/records";
import { signOutAndClear, sync } from "../src/sync";

const day = 24 * 60 * 60 * 1000;
const title = { name: "Not backed up yet" };
const keepOpen = "Keep TasteDiary open with a good connection, and";
let answer: () => Response;
const down = () => {
  throw new Error("no signal");
};
let person: string;
/** What the account has that this phone doesn't. */
let changes: object[];

beforeEach(() => {
  answer = down;
  person = "p1";
  changes = [];
  jest.spyOn(globalThis, "fetch").mockImplementation(async (address, options) => {
    const path = String(address).replace(/^https:\/\/[^/]+/, "");
    const profile = { id: person, name: "Sam", photo: null, signIns: ["apple"] };
    if (path === "/sign-in/code") return Response.json({ code: "one-time" });
    if (path === "/sign-in") return Response.json({ key: `key-${person}`, profile });
    if (path === "/sign-out") return new Response(null, { status: 204 });
    if (answer !== down && options?.method === "GET" && path.startsWith("/diary/changes")) {
      return Response.json({ changes, next: changes.length, more: false });
    }
    return answer();
  });
  jest.mocked(Apple.signInAsync).mockResolvedValue({ identityToken: "apple-token" } as never);
});

afterEach(async () => {
  await act(signOutAndClear);
  jest.restoreAllMocks();
});

const works = () => new Response(null, { status: 204 });
function log() {
  saveVisit({ place: { name: "Test Café", kind: "Coffee" }, score: 8 });
  // The router's test kit stops the app's clock but not the database's. A phone has only one.
  db.execSync("UPDATE visits SET created_at = datetime(changed_at / 1000, 'unixepoch')");
}
/** Tries again as many days from now. */
async function trySaving({ after }: { after: number }) {
  const now = jest.spyOn(Date, "now").mockReturnValue(new Date().getTime() + after * day);
  await act(() => sync());
  now.mockRestore();
}
const openProfile = () => renderRouter("./src/app", { initialUrl: "/profile" });

it("says nothing about a visit that has waited for two days", async () => {
  await signIn("apple");
  await act(async () => log());
  await trySaving({ after: 0 });
  await openProfile();
  await trySaving({ after: 2 });
  expect(screen.queryByRole("header", title)).toBeNull();
});

it("says so once visits have waited for more than three days, until they are saved", async () => {
  await signIn("apple");
  await act(async () => log());
  await act(async () => log());
  await trySaving({ after: 0 });
  await openProfile();
  await trySaving({ after: 3.1 });
  expect(screen.getByRole("header", title)).toBeOnTheScreen();
  expect(
    screen.getByText(
      `Your last 2 visits aren’t backed up. ${keepOpen} they’ll back up by themselves.`,
    ),
  ).toBeOnTheScreen();

  answer = works;
  await trySaving({ after: 3.2 });
  expect(screen.queryByRole("header", title)).toBeNull();

  // The next one starts its own three days.
  answer = down;
  await act(async () => log());
  await trySaving({ after: 3.3 });
  expect(screen.queryByRole("header", title)).toBeNull();
});

it("speaks of one visit, and of changes when it isn't only new visits", async () => {
  await signIn("apple");
  await act(async () => log());
  await trySaving({ after: 0 });
  await openProfile();
  await trySaving({ after: 4 });
  expect(
    screen.getByText(`Your last visit isn’t backed up. ${keepOpen} it’ll back up by itself.`),
  ).toBeOnTheScreen();
  const [visit] = readRecords().visits;
  const later = jest.spyOn(Date, "now").mockReturnValue(new Date().getTime() + 4 * day);
  await act(async () => changeVisit(visit!.id, { score: 9, removedPhotos: [], newPhotos: [] }));
  later.mockRestore();
  await trySaving({ after: 4 });
  expect(
    screen.getByText(
      `Your latest changes aren’t backed up. ${keepOpen} they’ll back up by themselves.`,
    ),
  ).toBeOnTheScreen();
});

it("doesn't show it to someone without an account, or to the next person", async () => {
  await signIn("apple");
  await act(async () => log());
  await trySaving({ after: -5 });
  await act(signOutAndClear);
  await act(async () => log());
  await openProfile();
  expect(screen.queryByRole("header", title)).toBeNull();
  person = "p2";
  await act(() => signIn("apple"));
  await trySaving({ after: 0 });
  expect(screen.queryByRole("header", title)).toBeNull();
});

it("says at once when the account is full, or has no room for photos", async () => {
  await signIn("apple");
  log();
  const [visit] = readRecords().visits;
  const full = (refused?: string[]) => () =>
    Response.json({ error: "account_full", refused }, { status: 413 });
  answer = full([visit!.id]);
  await openProfile();
  await trySaving({ after: 0 });
  expect(screen.getByRole("header", { name: "Your account is full" })).toBeOnTheScreen();
  expect(
    screen.getByText(/^Your newest visits and places to try aren’t backed up/),
  ).toBeOnTheScreen();
  // It stays the reason, however long it has been.
  await trySaving({ after: 4 });
  expect(screen.queryByRole("header", title)).toBeNull();
});

it("counts what needs a newer version of the app, until there is none", async () => {
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  const odd = (id: string, kind: string) => ({ id, kind, changedAt: 1, body: { from: "newer" } });
  changes = [odd("one", "visit")];
  await act(() => signIn("apple"));
  await openProfile();
  answer = works;
  await act(() => sync());
  expect(
    screen.getByRole("header", { name: "1 visit needs a newer version of TasteDiary" }),
  ).toBeOnTheScreen();
  changes = [odd("two", "visit"), odd("name:test bakery", "want")];
  await act(() => sync());
  expect(
    screen.getByRole("header", {
      name: "2 visits and 1 place to try need a newer version of TasteDiary",
    }),
  ).toBeOnTheScreen();
  const open = jest.spyOn(Linking, "openURL").mockResolvedValue();
  await fireEvent.press(screen.getByRole("button", { name: "Update" }));
  expect(open).toHaveBeenCalledTimes(1);

  changes = ["one", "two"].map((id) => ({ id, kind: "visit", changedAt: 2, body: null }));
  changes.push({ id: "name:test bakery", kind: "want", changedAt: 2, body: null });
  await act(() => sync());
  expect(screen.queryByText(/newer version of TasteDiary/)).toBeNull();
});
