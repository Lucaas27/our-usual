import { fireEvent, screen } from "@testing-library/react-native";
import { renderRouter } from "expo-router/testing-library";
import * as areas from "../src/areas";
import { db } from "../src/db";
import { isShortMapsLink, placeFromMaps, readMapsLink } from "../src/maps-link";
import { readRecords } from "../src/records";
import { reloadPlaces } from "../src/places";
import { forgetChosenArea } from "../src/search-area";
import { type PlaceRow, type Position, squareAt } from "../src/squares";

const short = "https://maps.app.goo.gl/MadeUp123";
const press = async (name: string | RegExp) =>
  fireEvent.press(await screen.findByRole("button", { name }));
const open = (link: string, text = "") =>
  renderRouter("./src/app", {
    initialUrl: `/want?link=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`,
  });

// Each test looks somewhere new, because the phone keeps what it has downloaded.
let turn = 0;
let pin: Position;
let id = 0;
const postcode = jest.spyOn(areas, "findPostcode");
let places: PlaceRow[];
let leadsTo: string | undefined;
let asked: { url: string; init?: RequestInit }[];
const row = (name: string, metres = 0, address = `${id + 1} Example St`): PlaceRow => [
  `made-up-${++id}`,
  name,
  "Coffee",
  address,
  pin.longitude,
  pin.latitude + metres / 111_195,
  0.9,
];
const google = (name: string) =>
  `https://www.google.com/maps/place/${encodeURIComponent(name).replaceAll("%20", "+")}/@51.1,-3.1,17z/data=!4m6!3m5!1s0x1:0x2!8m2!3d${pin.latitude}!4d${pin.longitude}!16s?entry=tts`;

beforeEach(() => {
  db.execSync("DELETE FROM visits; DELETE FROM wants; DELETE FROM places;");
  reloadPlaces();
  forgetChosenArea();
  pin = { longitude: -4 + ++turn / 4, latitude: 53.5 };
  places = [];
  asked = [];
  leadsTo = undefined;
  postcode.mockReset().mockImplementation(async (text) => (text === "AB1 2CD" ? pin : undefined));
  jest.spyOn(globalThis, "fetch").mockImplementation(async (address, init) => {
    const url = String(address);
    asked.push({ url, init });
    if (url.startsWith("https://maps.app.goo.gl/")) {
      if (!leadsTo) throw new Error("no signal");
      return { headers: new Headers({ location: leadsTo }) } as Response;
    }
    const [, square] = url.split("/places/")[1]!.split("/");
    const inSquare = places.filter(
      ([, , , , longitude, latitude]) => squareAt({ longitude, latitude }) === square,
    );
    return {
      ok: true,
      headers: new Headers(),
      json: async () => (square ? { places: inSquare } : { version: "v1" }),
    } as Response;
  });
});
afterEach(() => jest.mocked(fetch).mockRestore());

it("reads the name and the pin, not where the map was", () => {
  expect(readMapsLink(google("Test & Café"))).toEqual({ name: "Test & Café", position: pin });
  expect(readMapsLink("https://maps.apple.com/place?name=Test%20Pub&coordinate=53.4,-2.2")).toEqual(
    { name: "Test Pub", position: { latitude: 53.4, longitude: -2.2 } },
  );
  expect(readMapsLink("https://www.google.com/maps/place/Test/@53.4,-2.2,17z")).toEqual({
    name: "Test",
    position: undefined,
  });
  expect(readMapsLink("https://maps.apple.com/?ll=400,2&q=53.4,-2.2")).toEqual({});
  for (const other of [
    "https://example.com/maps/place/Test",
    "https://www.google.com/search?q=a",
  ]) {
    expect(readMapsLink(other)).toBeUndefined();
  }
});

it("asks Google only about Google's short links", async () => {
  for (const other of [
    "https://example.com/maps.app.goo.gl/a",
    "https://maps.app.goo.gl.example.com/a",
    "https://goo.gl/other",
    "https://bit.ly/a",
  ]) {
    expect(isShortMapsLink(other)).toBe(false);
  }
  leadsTo = "https://example.com/maps/place/Test";
  expect(await placeFromMaps(short)).toMatchObject({ name: undefined, position: undefined });
  expect(asked).toHaveLength(1);
  // It stops at the first answer, and Google can't tell who asks from a cookie.
  expect(asked[0]).toMatchObject({
    url: short,
    init: { redirect: "manual", credentials: "omit" },
  });
  asked = [];
  await open("https://example.com/buns", "Test Bakery");
  await screen.findByLabelText("Where do you want to go?");
  expect(asked.filter(({ url }) => !url.includes("/places/"))).toEqual([]);
});

it("fills in the real place, ready to save", async () => {
  places = [row("Other Café", 10), row("Test Café", 20), row("Test Café", 900)];
  leadsTo = google("The Test Cafe");
  await open(short);
  expect(await screen.findByText("Coffee, 2 Example St")).toBeOnTheScreen();
  expect(readRecords().wants).toEqual([]);
  await press("Save place");
  expect(readRecords().wants).toMatchObject([{ link: short }]);
});

it.each([
  ["Test Bakery Example Street", ["Test Bakery"], "Test Bakery"],
  ["Test Bakery", ["Test Bakery Leeds"], "Test Bakery Leeds"],
  ["Test Bakery", ["Test Bakery Leeds", "Test Bakery"], "Test Bakery"],
  ["Test Bakery", ["Test Bakery", "Test Bakery"], undefined],
  ["Test Bakery", ["Testing"], undefined],
  ["Testing", ["Test"], undefined],
])("takes %s among %j to be %s", async (name, known, expected) => {
  places = known.map((one) => row(one, 30));
  leadsTo = google(name);
  expect((await placeFromMaps(short)).place?.name).toBe(expected);
});

// What the Google Maps app shares leads to a name and address, and no pin.
const fromTheApp = (told: string) =>
  `https://maps.google.com/?q=${encodeURIComponent(told).replaceAll("%20", "+")}&ftid=0x1:0x2&entry=gps`;

it("finds the place by its postcode when Google gives only an address", async () => {
  places = [
    row("Test & Table", 150, "27-29 Example St, Testham"),
    row("Other Lounge", 150, "27-29 Example St, Testham"),
  ];
  leadsTo = fromTheApp("Test & Table, 27-29 Example St, Testham AB1 2CD, United Kingdom");
  await open(short);
  expect(await screen.findByText("Coffee, 27-29 Example St, Testham")).toBeOnTheScreen();
  await press("Save place");
  expect(readRecords().wants).toMatchObject([{ link: short }]);
  expect(asked.filter(({ url }) => !url.includes("/places/"))).toHaveLength(1);
});

it.each([
  // The number tells apart two of the same name, and lets one go by part of its name.
  [
    "Test Café, 8 Example St",
    [
      ["Test Café", "8 Example St"],
      ["Test Café", "20 Example St"],
    ],
    "8 Example St",
  ],
  ["Test Café Testham, 8 Example St", [["Test Café", "8 Example St"]], "8 Example St"],
  ["Test Café Testham, 8 Example St", [["Test Café", "20 Example St"]], undefined],
  [
    "Test Café, 8 Example St",
    [
      ["Test Café", "8 Example St"],
      ["Test Café", "8 Example St"],
    ],
    undefined,
  ],
])("takes %s among %j to be the one at %s", async (told, known, expected) => {
  places = known.map(([name, address]) => row(name!, 150, address));
  leadsTo = `https://www.google.com/maps/place/${encodeURIComponent(`${told}, Testham AB1 2CD`)}/data=!4m2!3m1!1s0x1:0x2`;
  expect((await placeFromMaps(short)).place?.address).toBe(expected);
});

it("searches for the name alone when there is no postcode, or not one we know", async () => {
  for (const told of [
    "Test Café, 8 Example St, Testham",
    "Test Café, 8 Example St, Testham ZZ9 9ZZ",
  ]) {
    leadsTo = fromTheApp(told);
    expect(await placeFromMaps(short)).toEqual({ name: "Test Café" });
  }
});

it("puts the name in the search, around the pin, and keeps the pin for a place added by hand", async () => {
  places = [row("Test Bakery", 20), row("Test Bakery", 40)];
  leadsTo = google("Test Bakery");
  await open(short);
  expect(await screen.findByLabelText("Where do you want to go?")).toHaveProp(
    "value",
    "Test Bakery",
  );
  expect(screen.getByText("Places near there")).toBeOnTheScreen();
  expect(await screen.findAllByText("Test Bakery")).toHaveLength(2);
  await press("Add “Test Bakery” by hand");
  await press("Bakery");
  await press("Save place");
  expect(readRecords().places).toMatchObject([{ name: "Test Bakery", position: pin }]);
});

it("falls back to the title that came with the link when Google can't be asked", async () => {
  await open(short, "Test Bakery");
  expect(await screen.findByLabelText("Where do you want to go?")).toHaveProp(
    "value",
    "Test Bakery",
  );
  expect(screen.getByText("maps.app.goo.gl")).toBeOnTheScreen();
});
