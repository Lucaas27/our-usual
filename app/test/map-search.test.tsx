import { act, fireEvent, screen } from "@testing-library/react-native";
import { renderRouter } from "expo-router/testing-library";
import { findAreas, loadPostcodes, loadSmallAreas } from "../src/areas";
import { db } from "../src/db";
import { reloadPlaces, saveVisit, saveWant } from "../src/places";
import { type PlaceRow, squareAt } from "../src/squares";

const manchester = { longitude: -2.24, latitude: 53.48 };
const {
  moves: { easeTo },
} = jest.requireMock("@maplibre/maplibre-react-native");

describe("finding an area", () => {
  beforeAll(loadSmallAreas);
  const names = (text: string, around = manchester) =>
    findAreas(text, around).map(({ name, detail }) => `${name}, ${detail}`);

  it("puts a big town before smaller areas, and the nearest of the same name first", () => {
    expect(names("york")[0]).toBe("York, Town or city");
    expect(names("ancoats")).toEqual(["Ancoats, Manchester"]);
    const [here] = findAreas("newton", manchester);
    const [there] = findAreas("newton", { longitude: -3.2, latitude: 55.9 });
    expect(here!.position).not.toEqual(there!.position);
  });

  it("finds a postcode with or without its space, and the area around it", async () => {
    const postcodes = await loadPostcodes();
    for (const typed of ["M4 5JD", "m45jd", " m4  5jd "]) {
      const [exact, wider] = findAreas(typed, manchester, postcodes);
      expect(exact).toMatchObject({ name: "M4 5JD", isExact: true });
      expect(Math.abs(exact!.position.latitude - 53.48)).toBeLessThan(0.02);
      expect(wider).toMatchObject({ name: "M4", zoom: 14 });
    }
  });

  it("offers the first half when that's all there is", async () => {
    const postcodes = await loadPostcodes();
    const first = (text: string) => findAreas(text, manchester, postcodes)[0]?.name;
    expect(first("M4")).toBe("M4");
    expect(first("M4 5")).toBe("M4");
    expect(first("M45")).toBe("M45");
    expect(first("SW1")).toMatch(/^SW1[A-Z]$/);
    expect(first("BT1 5GS")).toBe("BT1");
    expect(first("M4 9ZZ")).toBe("M4");
    expect(findAreas("ZZ99 9ZZ", manchester, postcodes)).toEqual([]);
  });
});

describe("from the map", () => {
  const row: PlaceRow = [
    "made-up-crumb",
    "Zebra Crumb",
    "Bakery",
    "2 Example Row",
    manchester.longitude,
    manchester.latitude,
    // Not sure enough to be on the map unasked.
    0.3,
  ];
  const press = async (name: string | RegExp) =>
    fireEvent.press(await screen.findByRole("button", { name }));
  const settle = (longitude: number, latitude: number) =>
    fireEvent(screen.getByTestId("map"), "onRegionDidChange", {
      nativeEvent: {
        bounds: [longitude - 0.01, latitude - 0.01, longitude + 0.01, latitude + 0.01],
      },
    });
  const search = async (text: string) => {
    await press("Town or postcode");
    await fireEvent.changeText(screen.getByLabelText("Find a town, postcode or place"), text);
    await act(async () => undefined);
  };

  beforeEach(async () => {
    db.execSync("DELETE FROM visits; DELETE FROM wants; DELETE FROM places;");
    reloadPlaces();
    easeTo.mockClear();
    jest.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      const [, square] = String(url).split("/places/")[1]!.split("/");
      const answer = square
        ? { places: square === squareAt(manchester) ? [row] : [] }
        : { version: "v1" };
      return { ok: true, json: async () => answer } as Response;
    });
  });
  afterEach(() => jest.restoreAllMocks());

  const openMap = async () => {
    await renderRouter("./src/app", { initialUrl: "/" });
    await press("Map");
    await settle(manchester.longitude, manchester.latitude);
    await act(async () => undefined);
  };

  it("goes to a postcode and marks it, until you go somewhere else", async () => {
    await openMap();
    await search("sw1a 1aa");
    await press(/^SW1A 1AA/);
    expect(easeTo).toHaveBeenLastCalledWith(expect.objectContaining({ zoom: 15, duration: 0 }));
    expect(screen.getByLabelText("SW1A 1AA, the postcode you searched for")).toBeOnTheScreen();
    await search("leeds");
    await press(/^Leeds,? ?Town or city/);
    expect(easeTo).toHaveBeenLastCalledWith(
      expect.objectContaining({ center: [-1.548, 53.796], zoom: 13.5 }),
    );
    expect(screen.queryByLabelText(/the postcode you searched for/)).toBeNull();
  });

  it("finds any place around, even with the map showing another kind", async () => {
    await openMap();
    await press("Coffee");
    await search("zebra");
    expect(screen.getByText("On this part of the map")).toBeOnTheScreen();
    await press(/Zebra Crumb/);
    expect(screen.getByText("Bakery, 2 Example Row")).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Log a visit here" })).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "All" })).toBeSelected();
  });

  it("finds yours by name or address, and opens one that isn't on the map", async () => {
    saveVisit({
      place: {
        name: "Corner Cup",
        kind: "Coffee",
        overtureId: "made-up-cup",
        address: "3 Zebra Lane",
        position: { longitude: -1.55, latitude: 53.8 },
      },
      score: 8,
    });
    saveWant({ name: "Zebra Typed", kind: "Coffee" });
    await openMap();
    await search("zebra");
    expect(screen.getByText("Your places")).toBeOnTheScreen();
    await press(/Corner Cup/);
    await settle(-1.55, 53.8);
    expect(screen.getByRole("button", { name: "Corner Cup, 8 out of 10" })).toBeSelected();
    await search("zebra typed");
    await press(/Zebra Typed/);
    expect(screen).toHavePathname(expect.stringMatching(/^\/place\//));
  });

  it("says when it finds nothing, and that other places need a signal", async () => {
    jest.mocked(globalThis.fetch).mockRejectedValue(new Error("no signal"));
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    await openMap();
    await settle(-5, 50.2);
    await search("qqqq");
    expect(screen.getByText(/^Nothing called “qqqq”/)).toBeOnTheScreen();
    expect(await screen.findByText("Other places here need a signal.")).toBeOnTheScreen();
  });
});
