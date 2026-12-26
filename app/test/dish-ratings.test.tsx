import { act, fireEvent, renderHook, screen } from "@testing-library/react-native";
import { renderRouter } from "expo-router/testing-library";
import { Alert } from "react-native";
import { db } from "../src/db";
import { type DishRating, dishesAt, type Rating } from "../src/dish-ratings";
import { reloadPlaces, saveVisit, usePlaces } from "../src/places";
import { readRecords } from "../src/records";

const open = (initialUrl: string) => renderRouter("./src/app", { initialUrl });
const press = async (name: string) => fireEvent.press(await screen.findByRole("button", { name }));
const button = (name: string) => screen.queryByRole("button", { name });
/** The dimmed screen behind the last panel. */
const tapOutside = async () =>
  fireEvent.press(
    screen.getAllByRole("button", { name: "Close", includeHiddenElements: true }).at(-1)!,
  );

const cafe = { name: "Test Café", kind: "Coffee" as const };
const rated = (all: Record<string, Rating>): DishRating[] =>
  Object.entries(all).map(([dish, rating]) => ({ dish, rating }));
const had = (visitedOn: string, dishes: string[], ratings: Record<string, Rating> = {}) =>
  saveVisit({ place: cafe, score: 6, visitedOn, dishes, dishRatings: rated(ratings) });
const placeId = () => readRecords().places[0]!.id;
const newest = () =>
  [...readRecords().visits].sort((a, b) => b.visitedOn.localeCompare(a.visitedOn))[0]!;

beforeEach(() => {
  db.execSync("DELETE FROM visits; DELETE FROM wants; DELETE FROM places;");
  reloadPlaces();
});
afterEach(() => jest.restoreAllMocks());

describe("on the form", () => {
  beforeEach(async () => {
    had("2020-01-01", ["Tea", "Cake"]);
    await open(`/log?placeId=${placeId()}`);
  });

  it("asks how a dish was before it adds it, and adds nothing without an answer", async () => {
    await press("Add Tea");
    expect(screen.getByText("How was it?")).toBeOnTheScreen();
    await tapOutside();
    expect(screen.queryByText("How was it?")).toBeNull();
    expect(button("Add Tea")).toBeOnTheScreen();
    await press("Add Tea");
    await press("Loved it");
    expect(button("Tea, Loved it")).toBeOnTheScreen();
    expect(screen.queryByText("Tap a dish to rate it")).toBeNull();
    await press("8");
    await press("Save visit");
    expect(newest()).toMatchObject({ dishes: ["Tea"], dishRatings: rated({ Tea: "loved" }) });
  });

  it("changes a rating from the dish's name, and takes the dish off with its cross", async () => {
    await press("Add Tea");
    await press("Add without rating");
    expect(screen.getByText("Tap a dish to rate it")).toBeOnTheScreen();
    await press("Tea, not rated");
    expect(button("Add without rating")).toBeNull();
    expect(button("Remove rating")).toBeNull();
    await press("OK");
    expect(screen.queryByText("Tap a dish to rate it")).toBeNull();
    await press("Tea, OK");
    expect(button("OK")).toBeSelected();
    expect(button("Loved it")).not.toBeSelected();
    await press("Remove rating");
    await press("Tea, not rated");
    await press("Not again");
    await press("Remove Tea");
    expect(button("Add Tea")).toBeOnTheScreen();
    // It starts afresh.
    await press("Add Tea");
    expect(button("Not again")).not.toBeSelected();
  });
});

it("starts a change from the ratings it has, and asks before throwing a new one away", async () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  had("2020-01-01", ["Tea", "Cake"], { Tea: "loved" });
  await open(`/visit/${newest().id}`);
  await press("Cake, not rated");
  await press("Not again");
  await press("Close");
  expect(alert).toHaveBeenCalledTimes(1);
  await press("Save changes");
  expect(newest().dishRatings).toEqual(rated({ Tea: "loved", Cake: "not-again" }));
});

it("rates a dish of an old visit on the place's page, and saves it at once", async () => {
  had("2020-01-01", ["Tea", "Cake"]);
  await open(`/place/${placeId()}`);
  await press("Rate Tea");
  await tapOutside();
  expect(newest().dishRatings).toEqual([]);
  await press("Rate Tea");
  await press("Loved it");
  expect(newest()).toMatchObject({
    dishes: ["Tea", "Cake"],
    dishRatings: rated({ Tea: "loved" }),
    score: 6,
  });
  expect(screen.getByText("Order again")).toBeOnTheScreen();
  await press("Tea, Loved it");
  await press("Remove rating");
  expect(button("Rate Tea")).toBeOnTheScreen();
  expect(screen.queryByText("Order again")).toBeNull();
});

it("says so when a rating can't be saved", async () => {
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  had("2020-01-01", ["Tea"]);
  await open(`/place/${placeId()}`);
  await press("Rate Tea");
  jest.spyOn(db, "withTransactionSync").mockImplementationOnce(() => {
    throw new Error("disk full");
  });
  await press("OK");
  expect(alert).toHaveBeenCalledWith("That didn’t work", expect.any(String));
  expect(button("Rate Tea")).toBeOnTheScreen();
});

it("sorts a place's dishes by the latest rating, with the earlier ones below", async () => {
  had("2020-01-01", ["Ramen", "Pie"], { Ramen: "loved", Pie: "not-again" });
  had("2020-01-02", ["ramen", "Tea"], { ramen: "loved" });
  had("2020-01-03", ["Ramen", "Pie", "Bun"], { Ramen: "not-again", Pie: "loved", Bun: "ok" });
  // Had again without a rating, so the one before it still counts.
  had("2020-01-04", ["Ramen"]);
  await open(`/place/${placeId()}`);
  const heading = await screen.findByText("Order again");
  expect(heading).toBeOnTheScreen();
  expect(screen.getByLabelText("Pie, 2 times, Rated Not again once before")).toBeOnTheScreen();
  expect(screen.getByLabelText("Ramen, 4 times, Loved it 2 times before")).toBeOnTheScreen();
  expect(screen.getByText("Also had")).toBeOnTheScreen();
  expect(screen.getByLabelText("Bun, 1 time")).toBeOnTheScreen();
  expect(screen.getByLabelText("Tea, 1 time")).toBeOnTheScreen();
  const { result } = await renderHook(() => usePlaces());
  expect(dishesAt(result.current[0]!).map(({ name, rating }) => [name, rating])).toEqual([
    ["Ramen", "not-again"],
    ["Pie", "loved"],
    ["Bun", "ok"],
    ["Tea", undefined],
  ]);
});

it("puts visits with a dish you loved first in a search", async () => {
  const at = (name: string, visitedOn: string, rating?: Rating) =>
    saveVisit({
      place: { name, kind: "Restaurant" },
      score: 6,
      visitedOn,
      dishes: ["Ramen", "Tea"],
      dishRatings: rating ? [{ dish: "Ramen", rating }] : [],
    });
  at("Test One", "2020-01-04");
  at("Test Two", "2020-01-03", "not-again");
  at("Test Three", "2020-01-02", "loved");
  // Loved once, but not the last time.
  at("Test Two", "2020-01-01", "loved");
  await open("/search");
  const found = async (typed: string) => {
    await fireEvent.changeText(screen.getByLabelText("Search your diary"), typed);
    await act(async () => undefined);
    return screen.getAllByText(/^Test (One|Two|Three)$/).map(({ children }) => children.join(""));
  };
  expect(await found("ramen")).toEqual(["Test Three", "Test One", "Test Two", "Test Two"]);
  expect(screen.getAllByText(/^Loved it:/)).toHaveLength(1);
  // The dish you loved isn't what you typed.
  expect(await found("tea")).toEqual(["Test One", "Test Two", "Test Three", "Test Two"]);
});
