import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import * as Apple from "expo-apple-authentication";
import Constants from "expo-constants";
import { renderRouter } from "expo-router/testing-library";
import { Linking } from "react-native";
import { signIn } from "../src/account";
import { readStatus } from "../src/outbox";
import { saveVisit } from "../src/places";
import { signOutAndClear, sync } from "../src/sync";
import { savePlacesAround } from "../src/uk-places";

let isTooOld: boolean;
let asked: { path: string; version?: string }[];

beforeEach(() => {
  isTooOld = false;
  asked = [];
  // The router's test kit leaves the version out of the app's settings.
  Constants.expoConfig!.version = "1.30.0";
  jest.spyOn(globalThis, "fetch").mockImplementation(async (address, options) => {
    const path = String(address).replace(/^https:\/\/[^/]+/, "");
    const headers = (options?.headers ?? {}) as Record<string, string>;
    asked.push({ path, version: headers["App-Version"] });
    // These work from any version.
    if (path === "/sign-out") return new Response(null, { status: 204 });
    if (isTooOld) return Response.json({ error: "too_old" }, { status: 426 });
    if (path === "/sign-in/code") return Response.json({ code: "one-time" });
    const profile = { id: "p1", name: "Sam", photo: null, signIns: ["apple"] };
    if (path === "/sign-in") return Response.json({ key: "secret-key", profile });
    throw new Error("no signal");
  });
  jest.mocked(Apple.signInAsync).mockResolvedValue({ identityToken: "apple-token" } as never);
});

afterEach(async () => {
  await act(signOutAndClear);
  jest.restoreAllMocks();
});

const press = (name: string) => fireEvent.press(screen.getByRole("button", { name }));
const logVisit = () =>
  act(async () => saveVisit({ place: { name: "Test Café", kind: "Coffee" }, score: 8 }));
const title = { name: "Time to update TasteDiary" };

it("says which version it is with every request", async () => {
  await signIn("apple");
  await savePlacesAround({ longitude: -2.24, latitude: 53.48 });
  expect(asked.map(({ path }) => path)).toContain("/places/current");
  expect(asked.map(({ version }) => version)).toEqual(asked.map(() => "1.30.0"));
});

it("doesn't ask anyone to update for want of signal", async () => {
  await renderRouter("./src/app", { initialUrl: "/" });
  await act(() => savePlacesAround({ longitude: -2.24, latitude: 53.48 }));
  expect(screen).toHavePathname("/");
});

it("asks someone without an account to update once finding places fails", async () => {
  await renderRouter("./src/app", { initialUrl: "/" });
  isTooOld = true;
  await act(() => savePlacesAround({ longitude: -2.24, latitude: 53.48 }));
  await waitFor(() => expect(screen).toHavePathname("/update"));
  expect(screen.getByRole("header", title)).toBeOnTheScreen();
  expect(
    screen.getByText(
      "This version is too old to find places. Your diary is safe on this phone. You can still read it and log visits.",
    ),
  ).toBeOnTheScreen();
});

it("lets someone read and add to their diary, and keeps what the account doesn't have", async () => {
  await signIn("apple");
  isTooOld = true;
  await logVisit();
  await renderRouter("./src/app", { initialUrl: "/" });
  await waitFor(() => expect(screen).toHavePathname("/update"));
  expect(
    screen.getByText(
      "This version is too old to reach your account. Your diary is safe on this phone. You can still read it and log visits, and they go to your account after you update.",
    ),
  ).toBeOnTheScreen();

  await press("Open my diary");
  expect(screen).toHavePathname("/");
  expect(screen.getAllByText("Test Café").length).toBeGreaterThan(0);
  await logVisit();
  await act(() => sync());
  // Once is enough. Trying again later mustn't get in the way.
  expect(screen).toHavePathname("/");
  expect(readStatus().unsent).toBe(2);
});

it("keeps a reminder in Settings, which opens where updates come from", async () => {
  await signIn("apple");
  isTooOld = true;
  await logVisit();
  await act(() => sync());
  const open = jest.spyOn(Linking, "openURL").mockRejectedValueOnce(new Error("no TestFlight"));
  open.mockResolvedValue();
  await renderRouter("./src/app", { initialUrl: "/settings" });
  await press("Open my diary");
  expect(screen).toHavePathname("/settings");
  expect(
    screen.getByText(
      "This version is too old to reach your account. 1 change is saved on this phone, and goes to your account after you update.",
    ),
  ).toBeOnTheScreen();
  await press("Update");
  expect(open.mock.calls.map(([url]) => url)).toEqual([
    "itms-beta://",
    "https://apps.apple.com/app/testflight/id899247664",
  ]);
});
