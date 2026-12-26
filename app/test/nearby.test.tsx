import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import * as Location from "expo-location";
import { router } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import { AppState } from "react-native";
import { db } from "../src/db";
import { reloadPlaces, saveVisit, saveWant } from "../src/places";
import { forgetSetting, saveSetting } from "../src/settings";

const here = { longitude: -2.24, latitude: 53.48 };
/** So many metres north of here. */
const north = (metres: number) => ({ ...here, latitude: here.latitude + metres / 111_195 });
const want = (name: string, metres?: number) =>
  saveWant({
    name,
    kind: "Bakery",
    position: metres === undefined ? undefined : north(metres),
  });
const press = async (name: string | RegExp) =>
  fireEvent.press(await screen.findByRole("button", { name }));
const open = () => renderRouter("./src/app", { initialUrl: "/" });
const line = /short walk away$/;

const allow = (granted: boolean) =>
  jest
    .mocked(Location.getForegroundPermissionsAsync)
    .mockResolvedValue({ granted, canAskAgain: false } as never);
const standAt = (position = here, accuracy = 20) =>
  jest
    .mocked(Location.getLastKnownPositionAsync)
    .mockResolvedValue({ coords: { ...position, accuracy } } as never);

beforeEach(() => {
  db.execSync("DELETE FROM visits; DELETE FROM wants; DELETE FROM places;");
  reloadPlaces();
  forgetSetting("nearby-hidden");
  allow(true);
  standAt();
  jest.mocked(Location.getLastKnownPositionAsync).mockClear();
});
afterEach(() => jest.restoreAllMocks());

it("says how many places to try are a short walk away, and opens them, the nearest first", async () => {
  want("Test Bakery", 900);
  want("Near Bakery", 200);
  want("Far Bakery", 1100);
  want("Somewhere");
  await open();
  await press("2 places you want to try are a short walk away");
  expect(screen.getByRole("header", { name: "A short walk away" })).toBeOnTheScreen();
  expect(screen.getAllByRole("button", { name: /^(Near|Far|Test) Bakery/ })).toHaveLength(2);
  expect(screen.getAllByText(/^\d+\sm$/).map((text) => text.props.children)).toEqual([
    "200\u00a0m",
    "900\u00a0m",
  ]);
  await press(/^Near Bakery/);
  expect(await screen.findByText("On your want to try list")).toBeOnTheScreen();
  expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
});

it("closes its list when a screen opens under it, such as something shared from another app", async () => {
  want("Near Bakery", 200);
  want("Test Bakery", 900);
  await open();
  await press("2 places you want to try are a short walk away");
  const list = () => screen.queryByText("A short walk away", { includeHiddenElements: true });
  expect(list()).not.toBeNull();
  await act(async () => router.push("/settings"));
  await waitFor(() => expect(list()).toBeNull());
});

it("names the only one, and opens its page", async () => {
  want("Test Bakery", 300);
  await open();
  await press("Test Bakery, which you want to try, is a short walk away");
  expect(await screen.findByText("On your want to try list")).toBeOnTheScreen();
});

it("goes once you have been there", async () => {
  want("Test Bakery", 300);
  await open();
  await screen.findByRole("button", { name: line });
  await act(async () => saveVisit({ place: { name: "Test Bakery", kind: "Bakery" }, score: 8 }));
  expect(screen.queryByRole("button", { name: line })).toBeNull();
});

it("stays hidden for the day, and comes back the next", async () => {
  want("Test Bakery", 300);
  await open();
  await press("Hide until tomorrow");
  expect(screen.queryByRole("button", { name: line })).toBeNull();
  await screen.unmount();
  await open();
  await waitFor(() => expect(Location.getLastKnownPositionAsync).toHaveBeenCalledTimes(2));
  expect(screen.queryByRole("button", { name: line })).toBeNull();
  await screen.unmount();
  saveSetting("nearby-hidden", "2026-01-01");
  await open();
  expect(await screen.findByRole("button", { name: line })).toBeOnTheScreen();
});

it.each([
  ["location is refused", () => allow(false)],
  ["the phone only roughly knows where it is", () => standAt(here, 3000)],
  ["nothing is near", () => standAt(north(-5000))],
  [
    "the phone can't say where it is",
    () => jest.mocked(Location.getLastKnownPositionAsync).mockRejectedValue(new Error("no fix")),
  ],
])("says nothing and asks for nothing when %s", async (_, set) => {
  set();
  want("Test Bakery", 300);
  await open();
  await waitFor(() => expect(Location.getForegroundPermissionsAsync).toHaveBeenCalled());
  await act(async () => void (await jest.advanceTimersByTimeAsync(50)));
  expect(screen.queryByRole("button", { name: line })).toBeNull();
  expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
});

it("doesn't look for you at all with nothing to try", async () => {
  await open();
  await act(async () => void (await jest.advanceTimersByTimeAsync(50)));
  expect(Location.getLastKnownPositionAsync).not.toHaveBeenCalled();
});

it("looks again when the app is opened later, but not each time you come back", async () => {
  const listen = jest.spyOn(AppState, "addEventListener").mockClear();
  want("Test Bakery", 300);
  standAt(north(-5000));
  await open();
  await waitFor(() => expect(Location.getLastKnownPositionAsync).toHaveBeenCalledTimes(1));
  standAt();
  const comeBack = () =>
    act(async () => {
      for (const [type, tell] of listen.mock.calls) if (type === "change") tell("active");
    });
  await comeBack();
  expect(screen.queryByRole("button", { name: line })).toBeNull();
  const now = Date.now();
  jest.spyOn(Date, "now").mockReturnValue(now + 6 * 60 * 1000);
  await comeBack();
  expect(await screen.findByRole("button", { name: line })).toBeOnTheScreen();
});
