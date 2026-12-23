import { fireEvent, screen } from "@testing-library/react-native";
import { renderRouter } from "expo-router/testing-library";
import { db } from "../src/db";
import { reloadPlaces, saveVisit } from "../src/places";

const open = (initialUrl: string) => renderRouter("./src/app", { initialUrl });
const press = async (name: string) => fireEvent.press(await screen.findByRole("button", { name }));

beforeEach(() => {
  db.execSync("DELETE FROM visits; DELETE FROM places;");
  reloadPlaces();
});

afterEach(() => jest.restoreAllMocks());

it("starts empty and invites you to log a visit", async () => {
  await open("/");
  expect(await screen.findByText("Where did you last eat or drink?")).toBeOnTheScreen();
});

it("saves a visit to a new place, then shows it in the list and on its own page", async () => {
  await open("/");
  await press("Log a visit");
  expect(screen.getByRole("button", { name: "Add a place to save" })).toBeDisabled();
  await fireEvent.changeText(screen.getByLabelText("Where did you go?"), " Test Noodle Bar ");
  expect(screen.getByRole("button", { name: "Choose what kind of place" })).toBeDisabled();
  await press("Restaurant");
  expect(screen.getByRole("button", { name: "Pick a score to save" })).toBeDisabled();
  await press("7");
  await press("9");
  expect(screen.getByRole("button", { name: "7" })).not.toBeSelected();
  await press("Yes");
  await press("Add what you had, price or a note");
  await fireEvent.changeText(screen.getByLabelText("What did you have?"), "Miso ramen");
  await fireEvent.changeText(screen.getByLabelText("Price"), "lots");
  expect(screen.getByRole("button", { name: "Check the price to save" })).toBeDisabled();
  await fireEvent.changeText(screen.getByLabelText("Price"), "12.5");
  await fireEvent.changeText(screen.getByLabelText("Note"), "Sit at the counter");
  await press("Save visit");

  expect(screen).toHavePathname("/");
  expect(screen.getByText("My list, 1 place")).toBeOnTheScreen();
  expect(screen.getByText("Restaurant, Today")).toBeOnTheScreen();
  await fireEvent.press(screen.getByText("Test Noodle Bar"));
  expect(await screen.findByText("Miso ramen, £12.50")).toBeOnTheScreen();
  expect(screen.getByText("Sit at the counter")).toBeOnTheScreen();
  expect(screen.getByText("Would go back")).toBeOnTheScreen();
});

it("adds another visit from the place's page without asking for the place again", async () => {
  saveVisit({ place: { name: "Test Café", kind: "Coffee" }, score: 6, visitedOn: "2026-01-02" });
  await open("/");
  await fireEvent.press(await screen.findByText("Test Café"));
  await press("Log a visit");
  expect(screen.queryByLabelText("Where did you go?")).toBeNull();
  await press("8");
  await press("Save visit");
  expect(await screen.findByText("2 visits")).toBeOnTheScreen();
});

it("offers places you've been while you type", async () => {
  saveVisit({ place: { name: "Test Café", kind: "Coffee" }, score: 6 });
  await open("/log");
  await fireEvent.changeText(await screen.findByLabelText("Where did you go?"), "caf");
  await press("Test Café");
  expect(screen.getByRole("button", { name: "Change place" })).toBeOnTheScreen();
});

it("keeps what you typed when saving fails", async () => {
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  saveVisit({ place: { name: "Test Café", kind: "Coffee" }, score: 6 });
  await open("/");
  await fireEvent.press(await screen.findByText("Test Café"));
  await press("Log a visit");
  await press("4");
  jest.spyOn(db, "withTransactionSync").mockImplementation(() => {
    throw new Error("disk full");
  });
  await press("Save visit");
  expect(screen.getByText(/That didn’t save/)).toBeOnTheScreen();
  expect(screen.getByRole("button", { name: "4" })).toBeSelected();
});

it("shows the map with its credit", async () => {
  await open("/");
  await press("Map");
  expect(screen.getByText(/OpenStreetMap/)).toBeOnTheScreen();
});

it("says so when a place isn't on the list", async () => {
  await open("/place/nowhere");
  expect(await screen.findByText("This place isn’t on your list")).toBeOnTheScreen();
});
