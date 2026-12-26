import type { PlaceRow } from "../src/squares";
import { squareAt, squaresAround } from "../src/squares";

const here = { longitude: -2.2374, latitude: 53.4809 };
/** One thousandth of a degree north is about 111 metres. */
const north = (thousandths: number) => ({ ...here, latitude: here.latitude + thousandths / 1000 });

let made = 0;
const row = (name: string, at = here, confidence = 0.9, address = "1 Example St"): PlaceRow => [
  `made-up-${++made}`,
  name,
  "Coffee",
  address,
  at.longitude,
  at.latitude,
  confidence,
];

// The server, made up: what is current, what each square holds, and whether there is signal.
let version = "v1";
let online = true;
let squares: Record<string, PlaceRow[]> = {};
const asked: string[] = [];
const servers = new Set<string>();
let answer: (path: string) => unknown;

/** A fresh copy of the module, as after installing the app. */
let phone: typeof import("../src/uk-places");

beforeEach(() => {
  version = "v1";
  online = true;
  squares = {};
  asked.length = 0;
  answer = (path) =>
    path === "current" ? { version } : { places: squares[path.split("/")[1]!] ?? [] };
  jest.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    const [server, path] = String(url).split("/places/") as [string, string];
    servers.add(server);
    asked.push(path);
    if (!online) throw new Error("no signal");
    return { ok: true, json: async () => answer(path) } as Response;
  });
  jest.isolateModules(() => {
    phone = require("../src/uk-places");
  });
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

const fill = (...places: PlaceRow[]) => {
  for (const place of places) {
    const name = squareAt({ longitude: place[4], latitude: place[5] });
    (squares[name] ??= []).push(place);
  }
};
const names = (text: string, near = here) =>
  phone.searchUkPlaces(text, near).map(({ name }) => name);

it("matches the standard web map's grid", () => {
  // Checked by hand against the published formula for zoom 13.
  expect(squareAt({ longitude: 0, latitude: 0 })).toBe("4096-4096");
  expect(squareAt({ longitude: -0.1278, latitude: 51.5074 })).toBe("4093-2724");
});

it("looks in the square you're in and the eight around it", () => {
  const around = squaresAround({ longitude: -0.1278, latitude: 51.5074 });
  expect(new Set(around).size).toBe(9);
  expect(around[0]).toBe("4093-2724");
  expect(around).toEqual(expect.arrayContaining(["4092-2723", "4094-2725"]));
});

it("finds a place just over the edge of the next square", async () => {
  const next = { ...here, longitude: here.longitude + 360 / 8192 };
  expect(squareAt(next)).not.toBe(squareAt(here));
  fill(row("Next door", next));
  expect(await phone.savePlacesAround(here)).toEqual({ missing: 0, noSignal: false });
  expect(names("next")).toEqual(["Next door"]);
});

it("still searches without signal once an area is saved, and downloads it only once", async () => {
  fill(row("Test Café"));
  await phone.savePlacesAround(here);
  expect(asked).toHaveLength(10);
  online = false;
  expect(await phone.savePlacesAround(here)).toEqual({ missing: 0, noSignal: false });
  expect(asked).toHaveLength(10);
  expect(names("test cafe")).toEqual(["Test Café"]);
});

it("says what is missing when there has never been signal", async () => {
  online = false;
  expect(await phone.savePlacesAround(here)).toEqual({ missing: 9, noSignal: true });
  expect(names("")).toEqual([]);
});

it("forgets the area used longest ago once it holds enough", async () => {
  const town = (index: number) => ({ longitude: -5 + index / 2, latitude: 52.5 });
  fill(...Array.from({ length: 12 }, (_, index) => row(`Town ${index}`, town(index))));
  for (let index = 0; index < 11; index++) await phone.savePlacesAround(town(index));
  // Using the first again makes the second the oldest.
  await phone.savePlacesAround(town(0));
  await phone.savePlacesAround(town(11));
  expect(names("", town(0))).toEqual(["Town 0"]);
  expect(names("", town(1))).toEqual([]);
  expect(names("", town(11))).toEqual(["Town 11"]);
});

it("tells a broken server from no signal", async () => {
  jest.spyOn(globalThis, "fetch").mockResolvedValue({ ok: false, status: 500 } as Response);
  expect(await phone.savePlacesAround(here)).toEqual({ missing: 9, noSignal: false });
});

it("picks up the squares that failed the next time", async () => {
  fill(row("Test Café"));
  const good = answer;
  answer = (path) => {
    if (path.endsWith(squareAt(here))) throw new Error("dropped");
    return good(path);
  };
  expect(await phone.savePlacesAround(here)).toEqual({ missing: 1, noSignal: false });
  answer = good;
  asked.length = 0;
  expect(await phone.savePlacesAround(here)).toEqual({ missing: 0, noSignal: false });
  expect(asked).toEqual([`v1/${squareAt(here)}`]);
  expect(names("test")).toEqual(["Test Café"]);
});

it("moves to a new month's places a day later, and keeps the old ones until then", async () => {
  jest.useFakeTimers({ now: new Date("2026-12-23T12:00:00Z") });
  fill(row("Closed since"));
  await phone.savePlacesAround(here);
  expect(names("")).toEqual(["Closed since"]);

  version = "v2";
  squares = {};
  fill(row("Newly opened"));
  await phone.savePlacesAround(here);
  expect(names("")).toEqual(["Closed since"]);

  jest.setSystemTime(new Date("2026-12-24T13:00:00Z"));
  online = false;
  await phone.savePlacesAround(here);
  expect(names("")).toEqual(["Closed since"]);

  online = true;
  await phone.savePlacesAround(here);
  expect(names("")).toEqual(["Newly opened"]);
});

it("asks once for a square that is already on its way, as when the map moves on", async () => {
  const next = { ...here, longitude: here.longitude + 360 / 8192 };
  fill(row("Test Café"), row("Next door", next));
  const both = await Promise.all([phone.savePlacesAround(here), phone.savePlacesAround(next)]);
  expect(both).toEqual([
    { missing: 0, noSignal: false },
    { missing: 0, noSignal: false },
  ]);
  // Which version is current, the nine squares around the first, and the three that only the second needs.
  expect(asked).toHaveLength(13);
  expect(new Set(asked).size).toBe(13);
  expect(names("test")).toEqual(["Test Café"]);
  expect(names("next", next)).toEqual(["Next door"]);
});

it("ignores an answer that isn't ours, such as a Wi-Fi sign-in page", async () => {
  fill(row("Test Café"));
  await phone.savePlacesAround(here);
  answer = () => ({ hello: "please sign in" });
  const away = { longitude: -0.1278, latitude: 51.5074 };
  expect(await phone.savePlacesAround(away)).toEqual({ missing: 9, noSignal: false });
  expect(names("test")).toEqual(["Test Café"]);
});

it("forgets the areas used longest ago, so the copy can't grow for ever", async () => {
  jest.useFakeTimers({ now: new Date("2026-12-23T12:00:00Z") });
  fill(row("Test Café"));
  await phone.savePlacesAround(here);
  for (let town = 1; town <= 12; town++) {
    jest.advanceTimersByTime(60_000);
    await phone.savePlacesAround({ longitude: -2.2374 + town / 4, latitude: 52 });
  }
  expect(names("test")).toEqual([]);
});

describe("ranking", () => {
  const search = async (text: string, ...places: PlaceRow[]) => {
    fill(...places);
    await phone.savePlacesAround(here);
    return names(text);
  };

  it("puts a better name match first at the same distance", async () => {
    expect(
      await search("anchor", row("The Old Anchor"), row("Anchor Tap"), row("Anchor"), row("Bell")),
    ).toEqual(["Anchor", "Anchor Tap", "The Old Anchor"]);
  });

  it("puts the nearest branch of a chain first", async () => {
    const result = await search(
      "chain",
      row("Chain", north(9), 0.9, "Far St"),
      row("Chain", north(1), 0.9, "Near St"),
    );
    expect(result).toHaveLength(2);
    expect(phone.searchUkPlaces("chain", here)[0]).toMatchObject({ address: "Near St" });
    expect(phone.searchUkPlaces("chain", here)[0]!.metresAway).toBeCloseTo(111, 0);
  });

  it("puts a doubtful place below a certain one next door", async () => {
    expect(
      await search("", row("Awards company", here, 0.5), row("Real café", north(0.3), 0.98)),
    ).toEqual(["Real café", "Awards company"]);
  });

  it.each([
    ["cafe", "Le Café"],
    ["nandos", "Nando's"],
    ["Nando’s", "Nandos"],
    ["crown and anchor", "The Crown & Anchor"],
    ["the crown", "Crown"],
    ["anch crow", "Crown & Anchor"],
    ["mcdonalds", "Mc Donald's"],
  ])("finds %j as %j", async (text, name) => {
    expect(await search(text, row(name), row("Something else"))).toEqual([name]);
  });

  it("uses the address to tell two branches apart", async () => {
    await search("", row("Chain", here, 0.9, "1 High St"), row("Chain", here, 0.9, "2 Low Rd"));
    expect(phone.searchUkPlaces("chain low", here).map(({ address }) => address)).toEqual([
      "2 Low Rd",
    ]);
  });

  it("returns no more than it was asked for", async () => {
    await search("", ...Array.from({ length: 30 }, () => row("Test Café")));
    expect(phone.searchUkPlaces("", here)).toHaveLength(20);
    expect(phone.searchUkPlaces("", here, 5)).toHaveLength(5);
  });
});

it("asks at the address where nobody keeps a record of the area, in a build for people", async () => {
  servers.clear();
  const real = __DEV__;
  Object.assign(globalThis, { __DEV__: false });
  try {
    jest.isolateModules(() => {
      phone = require("../src/uk-places");
    });
  } finally {
    Object.assign(globalThis, { __DEV__: real });
  }
  await phone.savePlacesAround(here);
  expect([...servers]).toEqual(["https://tastediary.lucasggomees.workers.dev"]);
});
