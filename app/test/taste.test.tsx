import { act, fireEvent, screen } from "@testing-library/react-native";
import { renderRouter } from "expo-router/testing-library";
import { db } from "../src/db";
import { type Entry, type Place, reloadPlaces, saveVisit, today, type Visit } from "../src/places";
import { busiestMonths, firstPeriod, tasteOf, yearsOf } from "../src/taste";
import { drawTowns, townsBeen } from "../src/towns-been";
import { cityAt } from "../src/towns";

const manchester = { longitude: -2.24, latitude: 53.48 };
const london = { longitude: -0.12, latitude: 51.5 };
const lisbon = { longitude: -9.14, latitude: 38.72 };
const button = (name: string | RegExp) => screen.findByRole("button", { name });
const press = async (name: string | RegExp) => fireEvent.press(await button(name));
const open = (initialUrl = "/taste") => renderRouter("./src/app", { initialUrl });

/** Entries as the diary has them, the latest first. */
function diary(...all: [name: string, visit: Partial<Visit>, place?: Partial<Place>][]): Entry[] {
  const places = new Map<string, Place>();
  const entries = all.map(([name, more, about]) => {
    const visit: Visit = {
      id: `${name} ${more.visitedOn}`,
      visitedOn: "2026-05-01",
      score: 7,
      dishes: [],
      dishRatings: [],
      people: [],
      noteShared: false,
      photos: [],
      lists: [],
      ...more,
    };
    const known = places.get(name);
    if (known) {
      known.visits.push(visit);
      return { visit, place: known };
    }
    const place: Place = {
      id: name,
      name,
      kind: "Coffee",
      sharesName: false,
      score: visit.score,
      visits: [visit],
      ...about,
    };
    places.set(name, place);
    return { visit, place };
  });
  return entries;
}

describe("what a diary says", () => {
  it("counts only the visits of the year, and what was new in it", () => {
    const entries = diary(
      ["Corner Cup", { visitedOn: "2026-03-02", score: 9, people: ["Sam"] }],
      ["Noodle Arch", { visitedOn: "2026-02-01", score: 8.5, people: ["sam", "Priya"] }],
      ["Corner Cup", { visitedOn: "2026-01-05", score: 8 }],
      ["Corner Cup", { visitedOn: "2025-12-30", score: 2, people: ["Mum", "Priya"] }],
    );
    const taste = tasteOf(entries, "2026", "2026-04-10");
    expect(taste).toMatchObject({ visits: 3, average: 8.5, newPlaces: 1 });
    expect(taste.mostVisited).toMatchObject({ place: { name: "Corner Cup" }, visits: 2 });
    expect(taste.mostWith).toEqual({ name: "Sam", visits: 2 });
    // The year so far.
    expect(taste.months.map(({ visits }) => visits)).toEqual([1, 1, 1, 0]);
    expect(tasteOf(entries, "2025", "2026-04-10").months).toHaveLength(12);
    const all = tasteOf(entries, "all", "2026-04-10");
    expect(all).toMatchObject({ visits: 4, newPlaces: 2, months: [] });
    expect(yearsOf(entries)).toEqual(["2026", "2025"]);
    // Neither year has enough by itself.
    expect(firstPeriod(entries)).toBe("all");
  });

  it("knows the dishes still loved, by how often you had them", () => {
    const loved = (dish: string) => [{ dish, rating: "loved" as const }];
    const entries = diary(
      ["Arch", { visitedOn: "2026-04-01", dishes: ["Ramen", "ramen"] }],
      ["Arch", { visitedOn: "2026-03-01", dishes: ["Ramen"], dishRatings: loved("Ramen") }],
      [
        "Cup",
        {
          visitedOn: "2026-02-02",
          dishes: ["Mocha"],
          dishRatings: [{ dish: "Mocha", rating: "ok" }],
        },
      ],
      ["Cup", { visitedOn: "2026-02-01", dishes: ["Mocha"], dishRatings: loved("Mocha") }],
      ["Loaf", { dishes: ["Croissant"], dishRatings: loved("croissant"), photos: ["a.jpg"] }],
    );
    const dishes = tasteOf(entries, "2026", "2026-05-10").loved;
    expect(dishes.map(({ name, times, photo }) => [name, times, photo])).toEqual([
      ["ramen", 2, undefined],
      ["Croissant", 1, "a.jpg"],
    ]);
  });

  it("shows a month by its best photo, and says which was busiest unless many were", () => {
    const entries = diary(
      ["Plain", { visitedOn: "2026-02-03", score: 10 }],
      ["Good", { visitedOn: "2026-02-02", score: 8, photos: ["good.jpg"] }],
      ["Poor", { visitedOn: "2026-02-01", score: 3, photos: ["poor.jpg"] }],
      ["Plain", { visitedOn: "2026-01-01", score: 5 }],
    );
    const { months } = tasteOf(entries, "2026", "2026-03-01");
    expect(months.map(({ best }) => best?.place.name)).toEqual(["Plain", "Good", undefined]);
    expect(busiestMonths(months)).toEqual(["2026-02"]);
    expect(busiestMonths(months.map((month) => ({ ...month, visits: 4 })))).toEqual([]);
    expect(busiestMonths(months.map((month) => ({ ...month, visits: 1 })))).toEqual([]);
  });
});

describe("towns", () => {
  const at = (name: string, position?: Place["position"], score = 7) =>
    diary([name, { score }, { position }])[0]!.place;

  it("says London for all of London, and nothing for abroad", () => {
    expect(cityAt({ longitude: -0.136, latitude: 51.513 })?.name).toBe("London");
    expect(cityAt({ longitude: -2.231, latitude: 53.417 })?.name).toBe("Manchester");
    expect(cityAt({ longitude: -3.1, latitude: 54.45 })?.name).toBe("Ambleside");
    expect(cityAt(lisbon)).toBeUndefined();
  });

  it("puts places in their towns, the town with the most first", () => {
    const { towns, elsewhere } = townsBeen([
      at("Soho", london),
      at("Fine", manchester, 6),
      at("Best", manchester, 9),
      at("Abroad", lisbon),
      at("By hand"),
    ]);
    expect(towns.map(({ name, places }) => [name, places.map((place) => place.name)])).toEqual([
      ["Manchester", ["Best", "Fine"]],
      ["London", ["Soho"]],
    ]);
    expect(elsewhere).toBe(2);
  });

  it("fits every town on the map, and joins those too close to tell apart", () => {
    const size = { width: 353, height: 300 };
    const { towns } = townsBeen([
      at("A", manchester),
      at("B", manchester),
      at("C", { longitude: -2.16, latitude: 53.41 }),
      at("D", { longitude: -2.978, latitude: 53.411 }),
      at("E", london),
      at("F", { longitude: -3.196, latitude: 55.952 }),
    ]);
    const { circles, zoom } = drawTowns(towns, size);
    expect(circles.reduce((sum, { places }) => sum + places, 0)).toBe(6);
    expect(circles.length).toBeLessThan(towns.length);
    for (const { x, y, size: across } of circles) {
      expect(x - across / 2).toBeGreaterThanOrEqual(0);
      expect(x + across / 2).toBeLessThanOrEqual(size.width);
      expect(y - across / 2).toBeGreaterThanOrEqual(0);
      expect(y + across / 2).toBeLessThanOrEqual(size.height);
    }
    expect(zoom).toBeLessThan(6);
    // One town alone is close up, in the middle.
    const alone = drawTowns(townsBeen([at("A", manchester)]).towns, size);
    expect(alone).toMatchObject({ zoom: 9.5, circles: [{ x: 176.5, y: 150 }] });
    expect(alone.centre.longitude).toBeCloseTo(-2.24);
    expect(alone.centre.latitude).toBeCloseTo(53.48);
  });
});

describe("the page", () => {
  const year = today().slice(0, 4);
  const lastYear = String(Number(year) - 1);
  const cup = {
    name: "Corner Cup",
    kind: "Coffee" as const,
    overtureId: "cup",
    position: manchester,
  };
  const arch = { name: "Arch", kind: "Restaurant" as const, overtureId: "arch", position: london };

  beforeEach(() => {
    db.execSync("DELETE FROM visits; DELETE FROM wants; DELETE FROM places;");
    reloadPlaces();
  });

  it("asks for five visits before it says anything", async () => {
    const twoMore = () =>
      act(() => {
        saveVisit({ place: cup, score: 8 });
        saveVisit({ place: cup, score: 8 });
      });
    await open();
    expect(await screen.findByText("Five visits to go")).toBeOnTheScreen();
    await twoMore();
    expect(await screen.findByText("Three more visits to go")).toBeOnTheScreen();
    expect(screen.getByText("2 visits so far")).toBeOnTheScreen();
    await twoMore();
    expect(await screen.findByText("One more visit to go")).toBeOnTheScreen();
    // The one on the page, and not the one in the menu.
    await fireEvent.press(screen.getAllByRole("button", { name: "Log a visit" })[0]!);
    expect(screen).toHavePathname("/log");
  });

  it("is in the menu, and shows this year or all time", async () => {
    for (let day = 1; day <= 5; day++) {
      saveVisit({
        place: cup,
        score: 8,
        visitedOn: `${lastYear}-08-0${day}`,
        dishes: ["Mocha"],
        dishRatings: [{ dish: "Mocha", rating: "loved" }],
        people: ["Sam"],
      });
    }
    saveVisit({ place: arch, score: 5, visitedOn: `${year}-01-01` });
    await open("/");
    await fireEvent.press(screen.getByRole("tab", { name: "Your taste" }));
    expect(screen).toHavePathname("/taste");
    // This year has too little to say yet.
    expect(await button(lastYear)).toBeSelected();
    expect(screen.getByText("You give 8 on average")).toBeOnTheScreen();
    expect(screen.getByLabelText("Visits, 5")).toBeOnTheScreen();
    expect(screen.getByLabelText("New places, 1")).toBeOnTheScreen();
    expect(screen.getByLabelText("Mocha at Corner Cup, 5 times")).toBeOnTheScreen();
    expect(screen.getByLabelText("You go back most to Corner Cup, 5 visits")).toBeOnTheScreen();
    expect(screen.getByLabelText("You go out most to Coffee places, 5 visits")).toBeOnTheScreen();
    expect(screen.getByLabelText("Most often with Sam, 5 visits")).toBeOnTheScreen();
    expect(screen.getByText("You went out most in August.")).toBeOnTheScreen();
    expect(screen.getByLabelText(`July ${lastYear}, no visits`)).toBeOnTheScreen();
    expect(screen.getByText("1 town, 1 place")).toBeOnTheScreen();

    await press("All time");
    expect(screen.getByText("You give 7.5 on average")).toBeOnTheScreen();
    expect(screen.getByLabelText("Places, 2")).toBeOnTheScreen();
    expect(screen.queryByText("A year in meals")).toBeNull();
    expect(screen.getByText("2 towns, 2 places")).toBeOnTheScreen();
  });

  it("opens a month in the calendar and a town on the map, every time", async () => {
    for (let day = 1; day <= 5; day++) {
      saveVisit({ place: cup, score: 8, visitedOn: `${lastYear}-08-0${day}` });
      saveVisit({ place: arch, score: 6, visitedOn: `${lastYear}-03-0${day}` });
    }
    await open();
    await press(`August ${lastYear}, 5 visits`);
    expect(screen).toHavePathname("/");
    expect(await button("Month")).toBeSelected();
    expect(screen.getByRole("header", { name: `August ${lastYear}` })).toBeOnTheScreen();
    await press("Next month");

    await fireEvent.press(screen.getByRole("tab", { name: "Your taste" }));
    await press(`August ${lastYear}, 5 visits`);
    expect(screen.getByRole("header", { name: `August ${lastYear}` })).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole("tab", { name: "Your taste" }));
    await press(/^London, Arch/);
    expect(await button("Map")).toBeSelected();
    const camera = screen.getByTestId("camera").props.initialViewState;
    expect(camera.center).toEqual([london.longitude, london.latitude]);

    // Going there by yourself opens it as it always does.
    await press("List");
    await press("Map");
    expect(screen.getByTestId("camera").props.initialViewState.bounds).toBeDefined();
    await press("Month");
    expect(screen.queryByRole("header", { name: `August ${lastYear}` })).toBeNull();
  });
});
