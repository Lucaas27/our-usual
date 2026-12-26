import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import * as Location from "expo-location";
import { renderRouter } from "expo-router/testing-library";
import { AccessibilityInfo, Alert, AppState, Linking } from "react-native";
import { db } from "../src/db";
import { type PlaceRow, squareAt } from "../src/squares";
import { type PlaceInfo, reloadPlaces, saveVisit, saveWant } from "../src/places";

const press = async (name: string) => fireEvent.press(await screen.findByRole("button", { name }));
const openMap = async () => {
  await renderRouter("./src/app", { initialUrl: "/" });
  await press("Map");
};
const load = () => fireEvent(screen.getByTestId("map"), "onDidFinishLoadingMap", {});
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
const {
  moves: { easeTo },
  useCurrentPosition: dot,
} = jest.requireMock("@maplibre/maplibre-react-native");
const allowLocation = () =>
  jest
    .mocked(Location.getForegroundPermissionsAsync)
    .mockResolvedValue({ granted: true } as Location.LocationPermissionResponse);
const lastKnown = jest.mocked(Location.getLastKnownPositionAsync);
const current = jest.mocked(Location.getCurrentPositionAsync);
const leeds = { coords: { longitude: -1.55, latitude: 53.8 } } as Location.LocationObject;
const camera = () => screen.getByTestId("camera").props.initialViewState;

beforeEach(() => {
  db.execSync("DELETE FROM visits; DELETE FROM wants; DELETE FROM places;");
  reloadPlaces();
  easeTo.mockClear();
  dot.mockReset().mockReturnValue({ coords: { longitude: -1.55, latitude: 53.8, accuracy: 10 } });
  lastKnown.mockReset().mockResolvedValue(leeds);
  current.mockReset();
  jest
    .mocked(Location.getForegroundPermissionsAsync)
    .mockResolvedValue({ granted: false } as Location.LocationPermissionResponse);
});

it("shows a score for places you've been and a different pin for want to try", async () => {
  saveVisit({ place: place("Good"), score: 9 });
  saveVisit({ place: place("Fine", -2.25), score: 6 });
  saveWant(place("Next", -2.23));
  await openMap();
  expect(screen.getAllByTestId("pin")).toHaveLength(3);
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
  expect(screen.getByText("Coffee, Next St")).toBeOnTheScreen();
  await press("See this place");
  expect(await screen.findByText("On your want to try list")).toBeOnTheScreen();
});

it("draws the best places in view as pins, and all the others as dots you can tap", async () => {
  for (let number = 0; number < 80; number++) {
    // Those in the west are the best.
    const longitude = number < 70 ? -2.24 : -1;
    saveVisit({ place: place(`Cafe ${number}`, longitude), score: number < 70 ? 9 : 6 });
  }
  const dots = () =>
    screen
      .getByTestId("source-dots")
      .props.data.features.map((one: GeoJSON.Feature) => one.properties?.name);
  await openMap();
  expect(screen.getAllByTestId("pin")).toHaveLength(60);
  expect(dots()).toHaveLength(20);
  expect(screen.queryByRole("button", { name: "Cafe 75, 6 out of 10" })).toBeNull();

  const id = screen
    .getByTestId("source-dots")
    .props.data.features.find((one: GeoJSON.Feature) => one.properties?.name === "Cafe 75")
    .properties.id;
  await fireEvent(screen.getByTestId("source-dots"), "press", {
    nativeEvent: { features: [{ properties: { id } }] },
  });
  expect(pin("Cafe 75, 6 out of 10")).toBeSelected();
  expect(screen.getByText("Coffee, Cafe 75 St")).toBeOnTheScreen();
  expect(dots()).toHaveLength(19);

  // Closer up, everything in view is a pin again.
  await showArea(-1.1, 53.4, -0.9, 53.5);
  expect(screen.getAllByTestId("pin")).toHaveLength(10);
  expect(dots()).toHaveLength(70);
});

it("opens the chosen place in Google Maps, or in Apple Maps without it", async () => {
  saveVisit({ place: place("Good"), score: 9 });
  const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue();
  const hasGoogle = jest.spyOn(Linking, "canOpenURL").mockResolvedValue(true);
  await openMap();
  await press("Open in Maps");
  expect(openURL).toHaveBeenLastCalledWith(
    "comgooglemaps://?q=Good%2C%20Good%20St&center=53.48,-2.24&zoom=17",
  );
  hasGoogle.mockResolvedValue(false);
  await press("Open in Maps");
  expect(openURL).toHaveBeenLastCalledWith("https://maps.apple.com/?q=Good&ll=53.48,-2.24");
  openURL.mockRestore();
  hasGoogle.mockRestore();
});

it('takes "Would go back" from the last visit, and hides it without an answer', async () => {
  const visit = (visitedOn: string, wouldGoBack?: boolean) =>
    saveVisit({ place: place("Good"), score: 9, visitedOn, wouldGoBack });
  visit("2020-01-01", true);
  visit("2020-02-01", false);
  await openMap();
  expect(screen.getByLabelText("Would go back, No")).toBeOnTheScreen();
  expect(screen.getByLabelText("Last visit, 1 Feb 2020")).toBeOnTheScreen();
  await act(async () => visit("2020-03-01"));
  expect(screen.queryByLabelText(/Would go back/)).toBeNull();
  await press("See your 3 visits");
  expect(await screen.findByText("Your visits")).toBeOnTheScreen();
});

it("shows only what's in view, and brings you back when nothing is", async () => {
  saveVisit({ place: place("Manchester"), score: 9 });
  saveVisit({ place: place("London", -0.12, 51.5), score: 7 });
  await openMap();
  expect(camera().bounds).toEqual([-2.24, 51.5, -0.12, 53.48]);
  await showArea(-0.2, 51.4, 0, 51.6);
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
  expect(screen.getAllByText("Good")[0]!).toBeOnTheScreen();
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

it("opens on where you are when location is allowed, and goes back there when you tap", async () => {
  allowLocation();
  await openMap();
  const button = await screen.findByRole("button", { name: "Go to my location" });
  expect(easeTo).not.toHaveBeenCalled();
  await load();
  expect(easeTo).toHaveBeenCalledTimes(1);
  expect(easeTo).toHaveBeenCalledWith(
    expect.objectContaining({ center: [-1.55, 53.8], duration: 0 }),
  );
  await fireEvent.press(button);
  expect(easeTo).toHaveBeenCalledTimes(2);
});

it("moves at once for someone with Reduce Motion on", async () => {
  allowLocation();
  await openMap();
  const reduce = (isOn: boolean) =>
    act(() => {
      for (const [name, listener] of jest.mocked(AccessibilityInfo.addEventListener).mock.calls) {
        if (name === "reduceMotionChanged") (listener as (isOn: boolean) => void)(isOn);
      }
    });
  await fireEvent.press(await screen.findByRole("button", { name: "Go to my location" }));
  expect(easeTo).toHaveBeenLastCalledWith(expect.objectContaining({ duration: 600 }));
  await reduce(true);
  await fireEvent.press(screen.getByRole("button", { name: "Go to my location" }));
  expect(easeTo).toHaveBeenLastCalledWith(expect.objectContaining({ duration: 0 }));
  await reduce(false);
});

it("gives a pin a touch area of 44 points", async () => {
  saveVisit({ place: place("Good"), score: 9 });
  saveVisit({ place: place("Fine", -2.25), score: 6 });
  await openMap();
  expect(pin("Fine, 6 out of 10")).toHaveStyle({ minWidth: 44, minHeight: 44 });
});

it("stays put as it opens once you've moved the map or tapped a pin", async () => {
  allowLocation();
  saveVisit({ place: place("Good"), score: 9 });
  await openMap();
  await tapPin(0);
  await load();
  expect(easeTo).not.toHaveBeenCalled();
  await openMap();
  await fireEvent(screen.getByTestId("map"), "onRegionIsChanging", {
    nativeEvent: { userInteraction: true },
  });
  await load();
  expect(easeTo).not.toHaveBeenCalled();
});

it("shows your places as it opens when it doesn't know where you are", async () => {
  allowLocation();
  dot.mockReturnValue(undefined);
  await openMap();
  await load();
  expect(easeTo).not.toHaveBeenCalled();
  expect(screen.queryByText("Couldn’t find where you are")).toBeNull();
});

describe("places that aren't on your lists", () => {
  const spot = { longitude: -2.24, latitude: 53.48 };
  const row = (name: string, sure = 0.9): PlaceRow => [
    `made-up-${name}`,
    name,
    "Bakery",
    `${name} Row`,
    spot.longitude,
    spot.latitude,
    sure,
  ];
  const others = () =>
    screen
      .getByTestId("source-others")
      .props.data.features.map((one: GeoJSON.Feature) => one.properties?.name);
  const tapOther = (name: string) =>
    fireEvent(screen.getByTestId("source-others"), "press", {
      nativeEvent: { features: [{ properties: { overtureId: `made-up-${name}` } }] },
    });
  const zoomIn = async () => {
    await showArea(-2.25, 53.47, -2.23, 53.49);
    await act(async () => undefined);
  };

  beforeEach(() => {
    jest.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      const [, square] = String(url).split("/places/")[1]!.split("/");
      const places = [row("Good"), row("Crumb"), row("Doubtful", 0.2)];
      const answer = square
        ? { places: square === squareAt(spot) ? places : [] }
        : { version: "v1" };
      return { ok: true, json: async () => answer } as Response;
    });
  });
  afterEach(() => jest.restoreAllMocks());

  it("shows them only close up, without your own or the doubtful ones", async () => {
    saveVisit({ place: place("Good"), score: 9 });
    await openMap();
    await showArea(-3, 53, -2, 54);
    expect(others()).toEqual([]);
    await zoomIn();
    expect(others()).toEqual(["Crumb"]);
  });

  it("logs a visit to the one you tap, which then is one of yours", async () => {
    await openMap();
    await zoomIn();
    expect(screen.getByText(/Tap any place to log a visit/)).toBeOnTheScreen();
    await tapOther("Crumb");
    expect(screen.getByText("Bakery, Crumb Row")).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Open in Maps" })).toBeOnTheScreen();
    await press("Log a visit here");
    await press("8");
    await press("Save visit");
    expect(await screen.findByRole("button", { name: "See your 1 visit" })).toBeOnTheScreen();
    expect(pin("Crumb, 8 out of 10")).toBeSelected();
    expect(others()).toEqual(["Good"]);
  });

  it("shows one kind, yours and others, until you tap it again", async () => {
    saveVisit({ place: place("Best"), score: 9 });
    saveVisit({ place: { ...place("Mine"), kind: "Bakery" }, score: 7 });
    await openMap();
    await zoomIn();
    expect(screen.getByText("Coffee, Best St")).toBeOnTheScreen();
    await press("Bakery");
    expect(screen.getAllByTestId("pin")).toHaveLength(1);
    expect(screen.getByText("Bakery, Mine St")).toBeOnTheScreen();
    expect(others()).toEqual(["Good", "Crumb"]);
    await press("Coffee");
    expect(others()).toEqual([]);
    expect(screen.getByText("Coffee, Best St")).toBeOnTheScreen();
    await press("Coffee");
    expect(screen.getAllByTestId("pin")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "All" })).toBeSelected();
  });

  it("never offers one of yours as another place, even with a kind you changed", async () => {
    saveVisit({ place: place("Good"), score: 9 });
    await openMap();
    await zoomIn();
    await press("Bakery");
    expect(others()).toEqual(["Crumb"]);
    expect(screen.getByText("None of your bakeries are in this area")).toBeOnTheScreen();
  });

  it("says there are none only once it has looked", async () => {
    await openMap();
    await showArea(-3, 53, -2, 54);
    await press("Takeaway");
    expect(screen.getByText("Zoom in to see takeaways around here")).toBeOnTheScreen();
    await zoomIn();
    expect(screen.getByText("No takeaways here")).toBeOnTheScreen();
    await press("Show every kind");
    expect(others()).toEqual(["Good", "Crumb"]);

    jest.mocked(globalThis.fetch).mockRejectedValue(new Error("no signal"));
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    await press("Takeaway");
    await showArea(-1.56, 53.79, -1.54, 53.81);
    await act(async () => undefined);
    expect(screen.getByText("Couldn’t load all the takeaways here")).toBeOnTheScreen();
  });

  it("saves the one you tap for later", async () => {
    await openMap();
    await zoomIn();
    await tapOther("Good");
    await press("Want to try");
    expect(await screen.findByText("Bakery, Good Row")).toBeOnTheScreen();
    await fireEvent.press((await screen.findAllByRole("button", { name: /^(Save|Add)/ })).at(-1)!);
    expect(pin("Good, want to try")).toBeSelected();
  });
});

it("has no button to go to you when location isn't allowed", async () => {
  await openMap();
  expect(screen.queryByRole("button", { name: "Go to my location" })).toBeNull();
});

it("shows you after location is allowed on another screen, or in Settings", async () => {
  const listen = jest.spyOn(AppState, "addEventListener");
  const back = () =>
    act(async () => {
      for (const [, change] of listen.mock.calls) void change("active");
    });
  await openMap();
  await press("Log a visit");
  allowLocation();
  await press("Close");
  expect(await screen.findByRole("button", { name: "Go to my location" })).toBeOnTheScreen();
  jest
    .mocked(Location.getForegroundPermissionsAsync)
    .mockResolvedValue({ granted: false } as Location.LocationPermissionResponse);
  await back();
  expect(screen.queryByRole("button", { name: "Go to my location" })).toBeNull();
});

it("stays zoomed out when the phone only knows roughly where you are", async () => {
  allowLocation();
  lastKnown.mockResolvedValue(null);
  current.mockResolvedValue({ coords: { ...leeds.coords, accuracy: 5000 } } as typeof leeds);
  await openMap();
  await press("Go to my location");
  expect(easeTo).toHaveBeenCalledWith(expect.objectContaining({ zoom: 11 }));
});

it("says so when it can't find you, and lets you try again", async () => {
  allowLocation();
  lastKnown.mockResolvedValue(null);
  current.mockRejectedValue(new Error("no position"));
  await openMap();
  await press("Go to my location");
  expect(await screen.findByText("Couldn’t find where you are")).toBeOnTheScreen();
  expect(easeTo).not.toHaveBeenCalled();
  lastKnown.mockResolvedValue(leeds);
  await press("Go to my location");
  expect(easeTo).toHaveBeenCalledTimes(1);
  expect(screen.queryByText("Couldn’t find where you are")).toBeNull();
});

it("stays put when you move the map while it's still finding you", async () => {
  allowLocation();
  let found: (position: Location.LocationObject) => void = () => undefined;
  lastKnown.mockReturnValue(new Promise((resolve) => (found = resolve)));
  await openMap();
  await press("Go to my location");
  expect(screen.getByRole("button", { name: "Go to my location" })).toBeDisabled();
  await fireEvent(screen.getByTestId("map"), "onRegionIsChanging", {
    nativeEvent: { userInteraction: true },
  });
  expect(screen.getByRole("button", { name: "Go to my location" })).toBeEnabled();
  await act(async () => found(leeds));
  expect(easeTo).not.toHaveBeenCalled();
});

it("says so when the maps app can't be opened", async () => {
  saveVisit({ place: place("Good"), score: 9 });
  jest.spyOn(Linking, "openURL").mockRejectedValue(new Error("no app"));
  jest.spyOn(Linking, "canOpenURL").mockResolvedValue(false);
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  await openMap();
  await press("Open in Maps");
  await waitFor(() =>
    expect(alert).toHaveBeenCalledWith(
      "That didn’t work",
      "The map couldn’t be opened. Try again in a while.",
    ),
  );
});
