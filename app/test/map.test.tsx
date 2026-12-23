import { fireEvent, screen } from "@testing-library/react-native";
import * as Location from "expo-location";
import { renderRouter } from "expo-router/testing-library";
import { db } from "../src/db";
import { type PlaceInfo, reloadPlaces, saveVisit, saveWant } from "../src/places";

const press = async (name: string) => fireEvent.press(await screen.findByRole("button", { name }));
const openMap = async () => {
  await renderRouter("./src/app", { initialUrl: "/" });
  await press("Map");
};
const place = (name: string, longitude = -2.24, latitude = 53.48): PlaceInfo => ({
  name,
  kind: "Coffee",
  overtureId: `made-up-${name}`,
  address: `${name} St`,
  position: { longitude, latitude },
});
const pin = (name: string) => screen.getByRole("button", { name });
/** A tap on a pin reaches the app through the map, not the view inside. */
const tapPin = (index: number) => fireEvent(screen.getAllByTestId("pin")[index]!, "press", {});
const showArea = (...bounds: [west: number, south: number, east: number, north: number]) =>
  fireEvent(screen.getByTestId("map"), "onRegionDidChange", { nativeEvent: { bounds } });
const camera = () => screen.getByTestId("camera").props.initialViewState;

beforeEach(() => {
  db.execSync("DELETE FROM visits; DELETE FROM wants; DELETE FROM places;");
  reloadPlaces();
});

it("shows a score for places you've been and a different pin for want to try", async () => {
  saveVisit({ place: place("Good"), score: 9 });
  saveVisit({ place: place("Fine", -2.25), score: 6 });
  saveWant(place("Next", -2.23));
  await openMap();
  expect(screen.getAllByTestId("pin")).toHaveLength(3);
  expect(screen.getByText("2 been, 1 to try in this area")).toBeOnTheScreen();
  expect(pin("Good, 9 out of 10")).toBeSelected();
  expect(pin("Fine, 6 out of 10")).not.toBeSelected();
  expect(pin("Next, want to try")).not.toBeSelected();
});

it("shows the place whose pin you tap, and opens its page", async () => {
  saveVisit({ place: place("Good"), score: 9 });
  saveWant(place("Next", -2.23));
  await openMap();
  expect(screen.getByText("Coffee, Good St")).toBeOnTheScreen();
  await tapPin(1);
  expect(pin("Next, want to try")).toBeSelected();
  expect(screen.queryByText("Coffee, Good St")).toBeNull();
  await fireEvent.press(screen.getByText("Coffee, Next St"));
  expect(await screen.findByText("On your want to try list")).toBeOnTheScreen();
});

it("counts only what's in view, and brings you back when nothing is", async () => {
  saveVisit({ place: place("Manchester"), score: 9 });
  saveVisit({ place: place("London", -0.12, 51.5), score: 7 });
  await openMap();
  expect(camera().bounds).toEqual([-2.24, 51.5, -0.12, 53.48]);
  await showArea(-0.2, 51.4, 0, 51.6);
  expect(screen.getByText("1 been, 0 to try in this area")).toBeOnTheScreen();
  expect(screen.getByText("Coffee, London St")).toBeOnTheScreen();
  await tapPin(1);
  await showArea(-4, 55, -3, 56);
  expect(screen.getByText("None of your places are in this area")).toBeOnTheScreen();
  expect(screen.queryByText("Coffee, London St")).toBeNull();
  expect(screen.getByRole("button", { name: "Show all my places" })).toBeOnTheScreen();
});

it("says plainly which places have no position", async () => {
  saveVisit({ place: { name: "Typed", kind: "Coffee" }, score: 9 });
  await openMap();
  expect(screen.getByText("No places on the map yet")).toBeOnTheScreen();
  expect(
    screen.getByText("1 place has no position yet, so it’s only in the list."),
  ).toBeOnTheScreen();
  expect(screen.queryAllByTestId("pin")).toEqual([]);
  expect(camera().center).toEqual([-2.2426, 53.4808]);
});

it("keeps the list working when the map can't load", async () => {
  saveVisit({ place: place("Good"), score: 9 });
  await openMap();
  await fireEvent(screen.getByTestId("map"), "onDidFailLoadingMap", { nativeEvent: null });
  expect(screen.getByText("Your places are still in the list")).toBeOnTheScreen();
  await press("List");
  expect(screen.getByText("Good")).toBeOnTheScreen();
});

it("shows where you are only when location is allowed, and never asks from here", async () => {
  const allowed = jest.mocked(Location.getForegroundPermissionsAsync);
  await openMap();
  expect(screen.queryByTestId("you")).toBeNull();
  allowed.mockResolvedValueOnce({ granted: true } as Location.LocationPermissionResponse);
  await press("List");
  await press("Map");
  expect(await screen.findByTestId("you")).toBeOnTheScreen();
  expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
});
