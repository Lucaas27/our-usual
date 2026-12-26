import { act, fireEvent, screen } from "@testing-library/react-native";
import * as Location from "expo-location";
import { renderRouter } from "expo-router/testing-library";
import { AppState, Linking } from "react-native";
import { db } from "../src/db";
import { reloadPlaces, saveVisit, saveWant } from "../src/places";
import { forgetChosenArea, manchester } from "../src/search-area";
import { type PlaceRow, type Position, squareAt } from "../src/squares";

const open = (initialUrl: string) => renderRouter("./src/app", { initialUrl });
const press = async (name: string | RegExp) =>
  fireEvent.press(await screen.findByRole("button", { name }));
const type = async (text: string) =>
  fireEvent.changeText(await screen.findByLabelText("Where did you go?"), text);

const permission = (granted: boolean, canAskAgain = !granted) =>
  ({ granted, canAskAgain }) as Location.LocationPermissionResponse;
const checked = jest.mocked(Location.getForegroundPermissionsAsync);
const asked = jest.mocked(Location.requestForegroundPermissionsAsync);
const lastKnown = jest.mocked(Location.getLastKnownPositionAsync);
const current = jest.mocked(Location.getCurrentPositionAsync);
const at = (position: Position) => ({ coords: position }) as Location.LocationObject;

// Each test looks somewhere new, because the phone keeps what it has downloaded.
let turn = 0;
let here: Position;
let id = 0;
const metresNorth = (metres: number) => ({ ...here, latitude: here.latitude + metres / 111_195 });
const row = (name: string, address: string, position = here, kind = "Coffee"): PlaceRow => [
  `made-up-${++id}`,
  name,
  kind,
  address,
  position.longitude,
  position.latitude,
  0.9,
];

let places: PlaceRow[];
let server: "up" | "broken" | "unreachable";
const requests: string[] = [];

beforeEach(() => {
  db.execSync("DELETE FROM visits; DELETE FROM wants; DELETE FROM places;");
  reloadPlaces();
  forgetChosenArea();
  here = { longitude: -4 + ++turn / 4, latitude: 52.5 };
  places = [];
  server = "up";
  requests.length = 0;
  checked.mockResolvedValue(permission(false));
  asked.mockResolvedValue(permission(true));
  lastKnown.mockResolvedValue(null);
  current.mockImplementation(async () => at(here));
  jest.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    requests.push(String(url));
    if (server === "unreachable") throw new Error("no signal");
    if (server === "broken") return { ok: false, status: 500 } as Response;
    const [, square] = String(url).split("/places/")[1]!.split("/");
    const inSquare = places.filter(
      ([, , , , longitude, latitude]) => squareAt({ longitude, latitude }) === square,
    );
    return {
      ok: true,
      json: async () => (square ? { places: inSquare } : { version: "v1" }),
    } as Response;
  });
});

afterEach(() => jest.restoreAllMocks());

const nearby = () => checked.mockResolvedValue(permission(true));

it("explains why before the phone asks, then suggests what's near you", async () => {
  places = [row("Test Café", "1 Example St", metresNorth(250))];
  await open("/log");
  expect(await screen.findByText(/We don’t store where you are/)).toBeOnTheScreen();
  expect(asked).not.toHaveBeenCalled();
  expect(requests).toEqual([]);
  await press("Use my location");
  expect(asked).toHaveBeenCalledTimes(1);
  expect(await screen.findByText("Coffee, 1 Example St, 250 m")).toBeOnTheScreen();
});

it("doesn't touch location when you log a visit from a place's own page", async () => {
  checked.mockClear();
  saveVisit({ place: { name: "Test Café", kind: "Coffee" }, score: 6 });
  await open("/");
  await fireEvent.press((await screen.findAllByText("Test Café"))[0]!);
  await press("Log a visit");
  expect(checked).not.toHaveBeenCalled();
});

it("sends only the names of map squares, never where you are", async () => {
  nearby();
  await open("/log");
  await screen.findByText(/No places near you yet/);
  expect(requests.length).toBeGreaterThanOrEqual(9);
  for (const url of requests) expect(url).toMatch(/\/places\/(current|v1\/\d+-\d+)$/);
  expect(JSON.stringify(db.getAllSync("SELECT * FROM places"))).toBe("[]");
});

it("logs a visit to the branch you picked, with a kind you can change", async () => {
  nearby();
  places = [
    row("Test Chain", "1 Near St", metresNorth(50)),
    row("Test Chain", "2 Far Rd", metresNorth(1500)),
  ];
  await open("/log");
  await type("chain");
  await fireEvent.press(await screen.findByText("Coffee, 2 Far Rd, 1.5 km"));
  expect(screen.getByText("2 Far Rd")).toBeOnTheScreen();
  await press("Kind of place, Coffee");
  await press("Bakery");
  await press("8");
  await press("Save visit");
  await fireEvent.press((await screen.findAllByText("Test Chain"))[0]!);
  expect(await screen.findByText("2 Far Rd")).toBeOnTheScreen();
  expect(screen.getByText("Bakery")).toBeOnTheScreen();

  const spot = `${places[1]![5]},${places[1]![4]}`;
  const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue();
  const hasGoogle = jest.spyOn(Linking, "canOpenURL").mockResolvedValue(false);
  await press("Find on map");
  expect(openURL).toHaveBeenLastCalledWith(`https://maps.apple.com/?q=Test%20Chain&ll=${spot}`);
  hasGoogle.mockResolvedValue(true);
  await press("Find on map");
  expect(openURL).toHaveBeenLastCalledWith(
    `comgooglemaps://?q=Test%20Chain%2C%202%20Far%20Rd&center=${spot}&zoom=17`,
  );
});

it("shows more places near you when you ask, and starts again for another search", async () => {
  nearby();
  places = Array.from({ length: 40 }, (_, index) =>
    row(`Café ${index + 1}`, `${index + 1} St`, metresNorth((index + 1) * 20)),
  );
  await open("/log");
  expect(await screen.findByText("Café 15")).toBeOnTheScreen();
  expect(screen.queryByText("Café 16")).toBeNull();
  await press("Show more places");
  expect(screen.getByText("Café 35")).toBeOnTheScreen();
  await press("Show more places");
  expect(screen.getByText("Café 40")).toBeOnTheScreen();
  expect(screen.queryByRole("button", { name: "Show more places" })).toBeNull();
  await type("café");
  expect(screen.queryByText("Café 16")).toBeNull();
  expect(screen.getByRole("button", { name: "Show more places" })).toBeOnTheScreen();
});

it("tells two branches apart by address in both lists", async () => {
  const chain = { name: "Test Chain", kind: "Coffee" as const };
  saveVisit({ place: { ...chain, overtureId: "one", address: "1 Near St" }, score: 8 });
  saveWant({ ...chain, overtureId: "two", address: "2 Far Rd" });
  saveVisit({ place: { name: "Only one", kind: "Coffee", address: "3 Other St" }, score: 5 });
  await open("/");
  expect(await screen.findByText(/1 Near St/)).toBeOnTheScreen();
  expect(screen.queryByText("3 Other St")).toBeNull();
  await fireEvent.press(screen.getByRole("tab", { name: "Want to try" }));
  expect(screen.getByText("Coffee, 2 Far Rd")).toBeOnTheScreen();
});

it("offers a saved place once, with its score, and adds the visit to it", async () => {
  nearby();
  places = [row("Test Café", "1 Example St")];
  saveVisit({
    place: {
      name: "Test Café",
      kind: "Bakery",
      overtureId: places[0]![0],
      address: "1 Example St",
    },
    score: 6,
  });
  await open("/log");
  await type("test cafe");
  await screen.findByText(/, 10 m$/);
  expect(screen.getAllByText("Test Café")).toHaveLength(1);
  expect(screen.getByRole("image", { name: "6 out of 10" })).toBeOnTheScreen();
  await fireEvent.press(screen.getByText("Test Café"));
  await press("8");
  await press("Save visit");
  await press("Rating");
  await fireEvent.press((await screen.findAllByText("Test Café"))[0]!);
  expect(await screen.findByText("2 visits")).toBeOnTheScreen();
});

it("adds a real place to want to try, and says when it's already there", async () => {
  nearby();
  places = [row("Test Pub", "1 Example St", here, "Pub or bar")];
  await open("/want");
  await fireEvent.press(await screen.findByText("Test Pub"));
  await press("Save place");
  expect(db.getAllSync("SELECT name, kind, overture_id, address FROM places")).toEqual([
    { name: "Test Pub", kind: "Pub or bar", overture_id: places[0]![0], address: "1 Example St" },
  ]);
  await fireEvent.press(await screen.findByRole("tab", { name: "Want to try" }));
  await press("Add a place");
  await fireEvent.press((await screen.findAllByText("Test Pub")).at(-1)!);
  expect(screen.getByText(/already on your want to try list/)).toBeOnTheScreen();
  expect(screen.getByRole("button", { name: "Already on your list" })).toBeDisabled();
});

const moveMapTo = (position: Position, userInteraction = true) =>
  fireEvent(screen.getByTestId("map"), "onRegionDidChange", {
    nativeEvent: { center: [position.longitude, position.latitude], userInteraction },
  });
const cameraCentre = () => screen.getByTestId("camera").props.initialViewState.center;

it("still works when you refuse, starting from Manchester until you choose an area", async () => {
  asked.mockResolvedValue(permission(false, false));
  places = [row("Test Café", "1 Example St")];
  await open("/log");
  await press("Use my location");
  expect(await screen.findByText(/Location is off for TasteDiary/)).toBeOnTheScreen();
  expect(screen.getByText("Places near central Manchester")).toBeOnTheScreen();
  await press("Change area");
  expect(cameraCentre()).toEqual([manchester.longitude, manchester.latitude]);
  await moveMapTo(here);
  await press("Look for places here");
  // No distance, because the app doesn't know where you are.
  expect(await screen.findByText("Coffee, 1 Example St")).toBeOnTheScreen();
  expect(screen.getByText("Places in the area you chose")).toBeOnTheScreen();
  expect(screen.queryByText(/Location is off/)).toBeNull();
});

it("notices when you turn location on in Settings and come back", async () => {
  const listen = jest.spyOn(AppState, "addEventListener");
  checked.mockResolvedValue(permission(false, false));
  await open("/log");
  await screen.findByText(/Location is off/);
  nearby();
  await act(async () => {
    for (const [, back] of listen.mock.calls) void back("active");
  });
  expect(await screen.findByText("Places near you")).toBeOnTheScreen();
});

it("lets you try again when the phone can't find you, and opens the map for another area there", async () => {
  nearby();
  current.mockRejectedValue(new Error("no position"));
  await open("/log");
  expect(await screen.findByText("Couldn’t find where you are.")).toBeOnTheScreen();
  current.mockImplementation(async () => at(here));
  await press("Find me again");
  expect(await screen.findByText("Places near you")).toBeOnTheScreen();
  await press("Change area");
  expect(cameraCentre()).toEqual([here.longitude, here.latitude]);
});

it.each([
  ["unreachable" as const, /^No signal/],
  ["broken" as const, /^Couldn’t download/],
])("when the server is %s, says so and lets you try again", async (state, message) => {
  nearby();
  server = state;
  places = [row("Test Café", "1 Example St")];
  await open("/log");
  expect(await screen.findByText(message)).toBeOnTheScreen();
  expect(screen.getByRole("button", { name: "Add a place by hand" })).toBeOnTheScreen();
  server = "up";
  await press("Try again");
  expect(await screen.findByText("Test Café")).toBeOnTheScreen();
  expect(screen.queryByText(message)).toBeNull();
});

it("says so when nothing matches, and carries the name over to add by hand", async () => {
  nearby();
  await open("/log");
  await type("Test Shed");
  expect(await screen.findByText(/^No “Test Shed” near you/)).toBeOnTheScreen();
  await press("Add “Test Shed” by hand");
  expect(screen.getByLabelText("Name of the place").props.value).toBe("Test Shed");
});

it("adds a place by hand with a pin, which can't land before you move the map", async () => {
  await open("/log");
  await press("Add a place by hand");
  await fireEvent.changeText(screen.getByLabelText("Name of the place"), "Test Shed");
  await press("Coffee");
  await press("Add a pin");
  // What the real map reports as it opens.
  await moveMapTo({ longitude: 0, latitude: 0 }, false);
  await moveMapTo(manchester, false);
  expect(screen.getByRole("button", { name: "Move the map to the place" })).toBeDisabled();
  await moveMapTo(here);
  await press("Put the pin here");
  await press("Next");
  await press("9");
  await press("Save visit");
  expect(db.getAllSync("SELECT name, longitude, latitude FROM places")).toEqual([
    { name: "Test Shed", ...here },
  ]);
});

it("opens the map for a pin where you are, once that is known", async () => {
  nearby();
  await open("/log");
  await screen.findByText("Places near you");
  await press("Add a place by hand");
  await press("Add a pin");
  expect(cameraCentre()).toEqual([here.longitude, here.latitude]);
});

it("can put a pin where you are, after you tap to go there", async () => {
  nearby();
  await open("/log");
  await press("Add a place by hand");
  await fireEvent.changeText(screen.getByLabelText("Name of the place"), "Test Shed");
  await press("Coffee");
  await press("Add a pin");
  await moveMapTo(manchester, false);
  const { easeTo } = jest.requireMock("@maplibre/maplibre-react-native").moves;
  easeTo.mockClear();
  await press("Go to my location");
  expect(easeTo).toHaveBeenCalledWith(
    expect.objectContaining({ center: [here.longitude, here.latitude] }),
  );
  await moveMapTo(here, false);
  await press("Put the pin here");
  await press("Next");
  await press("9");
  await press("Save visit");
  expect(db.getAllSync("SELECT longitude, latitude FROM places")).toEqual([here]);
});

it("won't let a pin land by mistake after the map fails and is tried again", async () => {
  await open("/log");
  await press("Add a place by hand");
  await press("Add a pin");
  await moveMapTo(manchester, false);
  await moveMapTo(here);
  await fireEvent(screen.getByTestId("map"), "onDidFailLoadingMap", { nativeEvent: null });
  await press("Try again");
  await moveMapTo({ longitude: 0, latitude: 0 }, false);
  await moveMapTo(manchester, false);
  expect(screen.getByRole("button", { name: "Move the map to the place" })).toBeDisabled();
});

it("still offers your location after you choose an area first", async () => {
  await open("/log");
  await press("Choose area");
  await moveMapTo({ longitude: -1.55, latitude: 53.8 });
  await press("Look for places here");
  expect(await screen.findByText("Places in the area you chose")).toBeOnTheScreen();
  await press("Use my location");
  expect(await screen.findByText("Places near you")).toBeOnTheScreen();
});

it("offers Settings for a chosen area when location is off", async () => {
  const settings = jest.spyOn(Linking, "openSettings").mockResolvedValue();
  checked.mockResolvedValue(permission(false, false));
  await open("/log");
  await press("Change area");
  await moveMapTo(here);
  await press("Look for places here");
  await press("Turn on location");
  expect(settings).toHaveBeenCalled();
});

it("gives no distances when the phone only knows roughly where you are", async () => {
  nearby();
  current.mockImplementation(async () => at({ ...here, accuracy: 5000 } as Position));
  places = [row("Test Café", "1 Example St", metresNorth(250))];
  await open("/log");
  expect(await screen.findByText("Coffee, 1 Example St")).toBeOnTheScreen();
  expect(screen.getByText("Places near you")).toBeOnTheScreen();
});

it("reaches the credits from the search and from the map", async () => {
  await open("/log");
  await fireEvent.press(await screen.findByRole("link", { name: /See credits/ }));
  expect(await screen.findByText(/Copyright 2024 Foursquare Labs, Inc/)).toBeOnTheScreen();
  expect(screen.getByText(/Overture Maps Foundation, overturemaps.org/)).toBeOnTheScreen();
  expect(screen.getByText(/OpenStreetMap contributors/)).toBeOnTheScreen();
  await press("Read the full licence here");
  expect(screen.getByText(/TERMS AND CONDITIONS FOR USE, REPRODUCTION/)).toBeOnTheScreen();
  await press("Close credits");
  expect(screen).toHavePathname("/log");
});

it("says so when the map can't load, and tries again", async () => {
  await open("/");
  await press("Map");
  await fireEvent(screen.getByTestId("map"), "onDidFailLoadingMap", { nativeEvent: null });
  expect(screen.getByText("The map couldn’t load")).toBeOnTheScreen();
  await press("Try again");
  expect(screen.queryByText("The map couldn’t load")).toBeNull();
});

it("won't let you confirm a spot on a map that didn't load", async () => {
  await open("/log");
  await press("Choose area");
  await fireEvent(screen.getByTestId("map"), "onDidFailLoadingMap", { nativeEvent: null });
  expect(screen.getByRole("button", { name: "The map couldn’t load" })).toBeDisabled();
  await press("Close the map");
  expect(screen.getByRole("button", { name: "Add a place by hand" })).toBeOnTheScreen();
});
