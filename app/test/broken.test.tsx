import { act, fireEvent, screen } from "@testing-library/react-native";
import type { SQLiteDatabase } from "expo-sqlite";
import { renderRouter } from "expo-router/testing-library";
import { db, openDiary, startProblem } from "../src/db";
import * as Outbox from "../src/outbox";
import { reloadPlaces, saveVisit } from "../src/places";
import { saveSetting } from "../src/settings";
import type * as Account from "../src/account";
import type * as UkPlaces from "../src/uk-places";

const press = (name: string) => fireEvent.press(screen.getByRole("button", { name }));
const header = (name: string) => screen.queryByRole("header", { name });
const sqlite = require("expo-sqlite") as typeof import("expo-sqlite");
const { openDatabaseSync } = sqlite;

beforeEach(() => {
  jest.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  jest.restoreAllMocks();
});

describe("a screen that can't be drawn", () => {
  let isBroken: boolean;
  beforeEach(() => {
    isBroken = true;
    const { useStatus } = Outbox;
    jest.spyOn(Outbox, "useStatus").mockImplementation(() => {
      if (isBroken) throw new Error("a made-up mistake");
      return useStatus();
    });
  });

  it("says so in its own place, with the menu still there, and comes back", async () => {
    await renderRouter("./src/app", { initialUrl: "/settings" });
    expect(header("Something went wrong")).toBeOnTheScreen();
    // Never what the error says, which may name a place.
    expect(screen.queryByText(/made-up mistake/)).toBeNull();
    await press("Open my diary");
    expect(screen).toHavePathname("/");
    expect(header("Something went wrong")).toBeNull();
  });

  it("can be tried again without closing the app", async () => {
    await renderRouter("./src/app", { initialUrl: "/settings" });
    await press("Try again");
    expect(header("Something went wrong")).toBeOnTheScreen();
    isBroken = false;
    await press("Try again");
    expect(header("Settings")).toBeOnTheScreen();
  });
});

it("keeps the menu when one of the main pages breaks", async () => {
  const lists = require("../src/ui/fresh-lists") as typeof import("../src/ui/fresh-lists");
  jest.spyOn(lists, "useFreshLists").mockImplementation(() => {
    throw new Error("a made-up mistake");
  });
  await renderRouter("./src/app", { initialUrl: "/lists" });
  expect(header("Something went wrong")).toBeOnTheScreen();
  expect(screen.queryByRole("button", { name: "Open my diary" })).toBeNull();
  await fireEvent.press(screen.getByLabelText("Diary"));
  expect(screen).toHavePathname("/");
  expect(header("Something went wrong")).toBeNull();
});

it("recovers when what is around the screens breaks", async () => {
  const notices = require("../src/notices") as typeof import("../src/notices");
  const broken = jest.spyOn(notices, "useNotices").mockImplementation(() => {
    throw new Error("a made-up mistake");
  });
  await renderRouter("./src/app", { initialUrl: "/" });
  expect(header("Something went wrong")).toBeOnTheScreen();
  broken.mockRestore();
  await press("Try again");
  expect(header("Something went wrong")).toBeNull();
  expect(screen.getByLabelText("Diary")).toBeOnTheScreen();
});

describe("a diary that doesn't open", () => {
  let isBroken: boolean;
  let wasDeleted: jest.Mock;
  let whole: SQLiteDatabase;
  beforeEach(() => {
    isBroken = true;
    wasDeleted = jest.fn();
    whole = db;
    Object.assign(sqlite, { deleteDatabaseSync: wasDeleted });
    jest.spyOn(sqlite, "openDatabaseSync").mockImplementation((...args) => {
      if (args[0] !== "tastediary.db") return openDatabaseSync(...args);
      if (isBroken) throw new Error("the disk is full");
      return whole;
    });
  });

  it("says so, takes a message, and opens once it can, with everything in it", async () => {
    saveVisit({ place: { name: "Test Café", kind: "Coffee" }, score: 8 });
    saveSetting("look", "light");
    await act(async () => openDiary());
    expect(startProblem()?.message).toBe("the disk is full");
    await renderRouter("./src/app", { initialUrl: "/" });
    expect(header("Your diary didn’t open")).toBeOnTheScreen();

    await press("Send us a message");
    expect(screen.getByLabelText("Your email")).toBeOnTheScreen();
    await press("Back");
    await press("Try again");
    expect(header("Your diary didn’t open")).toBeOnTheScreen();

    isBroken = false;
    await press("Try again");
    expect(header("Your diary didn’t open")).toBeNull();
    expect(screen.getAllByText("Test Café").length).toBeGreaterThan(0);
    // The one thing that must never happen to it.
    expect(wasDeleted).not.toHaveBeenCalled();
    db.execSync("DELETE FROM visits; DELETE FROM places;");
    saveSetting("look", "dark");
    reloadPlaces();
  });

  it("doesn't stop the rest of the app from loading", () => {
    jest.isolateModules(() => {
      const fresh = require("expo-sqlite") as typeof import("expo-sqlite");
      jest.spyOn(fresh, "openDatabaseSync").mockImplementation((...args) => {
        if (args[0] === "tastediary.db") throw new Error("the disk is full");
        return openDatabaseSync(...args);
      });
      const { startProblem: problem } = require("../src/db") as typeof import("../src/db");
      for (const file of ["places", "sync", "notices", "lists", "uk-places"]) {
        require(`../src/${file}`);
      }
      expect(problem()?.message).toBe("the disk is full");
    });
  });
});

describe("the copy of places", () => {
  function load(failures: number) {
    const deleted = jest.fn();
    let copy!: typeof UkPlaces;
    let left = failures;
    jest.isolateModules(() => {
      const fresh = require("expo-sqlite") as typeof import("expo-sqlite");
      Object.assign(fresh, { deleteDatabaseSync: deleted });
      jest.spyOn(fresh, "openDatabaseSync").mockImplementation((...args) => {
        const opened = openDatabaseSync(...args);
        if (args[0] !== "uk-places.db" || left-- <= 0) return opened;
        const broken = () => {
          throw new Error("file is not a database");
        };
        return Object.assign(opened, { getAllSync: broken, closeSync: () => undefined });
      });
      copy = require("../src/uk-places") as typeof UkPlaces;
    });
    return { copy, deleted };
  }

  it("is made again when it can't be opened", () => {
    const { copy, deleted } = load(1);
    expect(deleted).toHaveBeenCalledTimes(1);
    expect(deleted.mock.lastCall?.[0]).toBe("uk-places.db");
    expect(copy.searchUkPlaces("cafe", { longitude: -2.24, latitude: 53.48 })).toEqual([]);
  });

  it("never stops the app, even when a new one can't be made", () => {
    const { copy } = load(2);
    expect(copy.searchUkPlaces("cafe", { longitude: -2.24, latitude: 53.48 })).toEqual([]);
  });
});

describe("the account in the keychain", () => {
  const profile = { id: "p1", name: "Sam", photo: null, signIns: ["apple"] };
  function load(saved: string) {
    let account!: typeof Account;
    jest.isolateModules(() => {
      const secure = require("expo-secure-store") as typeof import("expo-secure-store");
      void secure.setItemAsync("account", saved);
      account = require("../src/account") as typeof Account;
    });
    return account.readAccount();
  }

  it("signs in when it has everything", () => {
    expect(load(JSON.stringify({ key: "k", profile }))?.profile.name).toBe("Sam");
    expect(load(JSON.stringify({ key: "k", profile: { ...profile, name: null } }))).toBeDefined();
  });

  it.each([
    "null",
    "[]",
    "not JSON",
    JSON.stringify({ key: "k" }),
    JSON.stringify({ profile }),
    JSON.stringify({ key: "", profile }),
    JSON.stringify({ key: "k", profile: { ...profile, id: 7 } }),
    JSON.stringify({ key: "k", profile: { ...profile, signIns: undefined } }),
  ])("counts as signed out when it is %s", (saved) => {
    expect(load(saved)).toBeUndefined();
  });
});
