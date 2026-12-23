import type * as Places from "../src/places";

it("keeps visits logged before the app knew real places", () => {
  const { DatabaseSync } = jest.requireActual("node:sqlite");
  // The phone's database exactly as the version before left it.
  const old = new DatabaseSync(":memory:");
  old.exec(`
    CREATE TABLE places (id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, kind TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE visits (id TEXT PRIMARY KEY NOT NULL,
      place_id TEXT NOT NULL REFERENCES places (id), visited_on TEXT NOT NULL,
      score INTEGER NOT NULL CHECK (score BETWEEN 1 AND 10), would_go_back INTEGER, had TEXT, price_pence INTEGER, note TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE wants (place_id TEXT PRIMARY KEY NOT NULL REFERENCES places (id), note TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE photos (file TEXT PRIMARY KEY NOT NULL,
      visit_id TEXT NOT NULL REFERENCES visits (id) ON DELETE CASCADE, position INTEGER NOT NULL);
    INSERT INTO places (id, name, kind) VALUES ('a', 'Test Café', 'Coffee'), ('b', 'Test Pub', 'Pub or bar');
    INSERT INTO visits (id, place_id, visited_on, score, had, note)
      VALUES ('v', 'a', '2026-01-02', 7, ' Ramen and gyoza ', 'Nice'), ('w', 'a', '2026-01-01', 8, '', NULL);
    INSERT INTO wants (place_id) VALUES ('b');
    PRAGMA user_version = 3;`);

  jest.isolateModules(() => {
    const sqlite = require("expo-sqlite");
    const { openDatabaseSync } = sqlite;
    jest.spyOn(sqlite, "openDatabaseSync").mockImplementation((...args) => {
      const [name] = args as [string];
      if (name !== "tastediary.db") return openDatabaseSync(name);
      return {
        execSync: (sql: string) => old.exec(sql),
        runSync: (sql: string, values: never[] = []) => old.prepare(sql).run(...values),
        getAllSync: (sql: string, values: never[] = []) => old.prepare(sql).all(...values),
        withTransactionSync: (task: () => void) => task(),
      };
    });
    const { saveVisit } = require("../src/places") as typeof Places;
    // Still the same place, by its name, because neither has an ID.
    saveVisit({ place: { name: "test café", kind: "Coffee" }, score: 9.2, dishes: ["Filter"] });
  });

  expect(old.prepare("SELECT id, name, overture_id, latitude FROM places").all()).toEqual([
    { id: "a", name: "Test Café", overture_id: null, latitude: null },
    { id: "b", name: "Test Pub", overture_id: null, latitude: null },
  ]);
  expect(old.prepare("SELECT score, note FROM visits ORDER BY score").all()).toEqual([
    { score: 7, note: "Nice" },
    { score: 8, note: null },
    { score: 9.2, note: null },
  ]);
  // One line of text stays one dish, and an empty one is no dish.
  expect(
    old.prepare("SELECT score, name FROM dishes JOIN visits ON id = visit_id ORDER BY score").all(),
  ).toEqual([
    { score: 7, name: "Ramen and gyoza" },
    { score: 9.2, name: "Filter" },
  ]);
});
