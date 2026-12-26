import type * as Database from "../src/db";
import type * as Outbox from "../src/outbox";
import type * as Places from "../src/places";
import type * as Records from "../src/records";

type Values = (string | number | null)[];
type NodeDatabase = {
  exec: (sql: string) => void;
  prepare: (sql: string) => {
    run: (...values: Values) => void;
    all: (...values: Values) => object[];
  };
};

/** Makes the app open this database when it is loaded next. `run` can get in the way of its SQL. */
function openWith(old: NodeDatabase, run = (sql: string) => old.exec(sql)) {
  const sqlite = require("expo-sqlite");
  const { openDatabaseSync } = sqlite;
  jest.spyOn(sqlite, "openDatabaseSync").mockImplementation((...args) => {
    const [name] = args as [string];
    if (name !== "tastediary.db") return openDatabaseSync(name);
    return {
      execSync: run,
      runSync: (sql: string, values: Values = []) => old.prepare(sql).run(...values),
      getAllSync: (sql: string, values: Values = []) => old.prepare(sql).all(...values),
      // The same as in setup.tsx and on the phone, so that half a step is never kept.
      withTransactionSync: (task: () => void) => {
        old.exec("BEGIN");
        try {
          task();
          old.exec("COMMIT");
        } catch (error) {
          old.exec("ROLLBACK");
          throw error;
        }
      },
      closeSync: () => undefined,
    };
  });
}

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
    openWith(old);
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

it("reads a diary saved before lists, with everything in none", () => {
  const { DatabaseSync } = jest.requireActual("node:sqlite");
  // The phone's database exactly as the version before left it.
  const old = new DatabaseSync(":memory:");
  old.exec(`
    CREATE TABLE places (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        kind TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      , overture_id TEXT, address TEXT, longitude REAL, latitude REAL CHECK ((latitude IS NULL) = (longitude IS NULL)));
    CREATE TABLE visits (
        id TEXT PRIMARY KEY NOT NULL,
        place_id TEXT NOT NULL REFERENCES places (id),
        visited_on TEXT NOT NULL,
        score INTEGER NOT NULL CHECK (score BETWEEN 1 AND 10),
        would_go_back INTEGER CHECK (would_go_back IN (0, 1)),
        price_pence INTEGER CHECK (price_pence >= 0),
        note TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      , in_copy INTEGER NOT NULL DEFAULT 0, changed_at INTEGER NOT NULL DEFAULT 0);
    CREATE INDEX visits_by_place ON visits (place_id);
    CREATE TABLE wants (
        place_id TEXT PRIMARY KEY NOT NULL REFERENCES places (id),
        note TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      , changed_at INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE photos (
        file TEXT PRIMARY KEY NOT NULL,
        visit_id TEXT NOT NULL REFERENCES visits (id) ON DELETE CASCADE,
        position INTEGER NOT NULL
      );
    CREATE INDEX photos_by_visit ON photos (visit_id);
    CREATE UNIQUE INDEX places_by_overture_id ON places (overture_id);
    CREATE TABLE dishes (
        visit_id TEXT NOT NULL REFERENCES visits (id) ON DELETE CASCADE,
        position INTEGER NOT NULL,
        name TEXT NOT NULL,
        PRIMARY KEY (visit_id, position)
      );
    CREATE TABLE companions (
        visit_id TEXT NOT NULL REFERENCES visits (id) ON DELETE CASCADE,
        position INTEGER NOT NULL,
        name TEXT NOT NULL,
        PRIMARY KEY (visit_id, position)
      );
    CREATE TABLE last_copy (id INTEGER PRIMARY KEY CHECK (id = 1), saved_on TEXT NOT NULL);
    CREATE TABLE settings (name TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
    CREATE TABLE unsent (
        id TEXT PRIMARY KEY NOT NULL,
        kind TEXT NOT NULL CHECK (kind IN ('visit', 'want')),
        changed_at INTEGER NOT NULL
      );
    CREATE TABLE photo_jobs (
        file TEXT PRIMARY KEY NOT NULL,
        job TEXT NOT NULL CHECK (job IN ('send', 'fetch'))
      );
    CREATE TABLE account_here (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        person_id TEXT NOT NULL,
        seen INTEGER NOT NULL
      );
    INSERT INTO places (id, name, kind, overture_id) VALUES
      ('a', 'Test Café', 'Coffee', 'made-up-1'), ('b', 'Test Pub', 'Pub or bar', NULL);
    INSERT INTO visits (id, place_id, visited_on, score, would_go_back, price_pence, note,
        created_at, changed_at)
      VALUES ('v', 'a', '2026-01-02', 7.5, 1, 450, 'Nice', '2026-01-02 10:00:00', 5);
    INSERT INTO dishes VALUES ('v', 0, 'Ramen');
    INSERT INTO companions VALUES ('v', 0, 'Alex');
    INSERT INTO photos VALUES ('p.jpg', 'v', 0);
    INSERT INTO wants (place_id, note, created_at, changed_at)
      VALUES ('b', 'Pies', '2026-01-03 10:00:00', 6);
    INSERT INTO unsent VALUES ('v', 'visit', 5);
    INSERT INTO account_here VALUES (1, 'sam', 7);
    PRAGMA user_version = 8;`);

  jest.isolateModules(() => {
    openWith(old);
    const { changeVisit } = require("../src/places") as typeof Places;
    const { readRecords } = require("../src/records") as typeof Records;
    const { accountHere, readStatus } = require("../src/outbox") as typeof Outbox;
    const before = readRecords();
    const visit = {
      id: "v",
      placeId: "a",
      visitedOn: "2026-01-02",
      score: 7.5,
      pricePence: 450,
      note: "Nice",
      dishes: ["Ramen"],
      dishRatings: [],
      people: ["Alex"],
      photos: ["p.jpg"],
      lists: [],
      createdAt: "2026-01-02 10:00:00",
    };
    expect(before.visits).toEqual([visit]);
    expect(before.wants).toEqual([
      { placeId: "b", note: "Pies", lists: [], createdAt: "2026-01-03 10:00:00" },
    ]);
    expect(readStatus().unsent).toBe(1);
    // It asks for everything again, in case another phone has put some of it in lists.
    expect(accountHere()).toEqual({ personId: "sam", seen: 0 });
    changeVisit("v", { score: 8, removedPhotos: [], newPhotos: [], addedLists: ["us"] });
    expect(readRecords().visits).toMatchObject([{ score: 8, lists: ["us"], photos: ["p.jpg"] }]);
  });
});

/** An empty diary as the version before a step left it. The step is found by some of its words. */
function justBefore(words: string) {
  const { DatabaseSync } = jest.requireActual("node:sqlite");
  const old: NodeDatabase = new DatabaseSync(":memory:");
  const steps: string[] = [];
  jest.isolateModules(() => {
    openWith(new DatabaseSync(":memory:"), (sql) => void steps.push(sql));
    expect((require("../src/db") as typeof Database).startProblem()).toBeUndefined();
  });
  const all = steps.filter((sql) => !sql.includes("PRAGMA"));
  const count = all.findIndex((sql) => sql.includes(words));
  expect(count).toBeGreaterThan(0);
  old.exec(`${all.slice(0, count).join(";\n")};
    PRAGMA user_version = ${count};`);
  return old;
}

it("takes in the ratings that an earlier version passed on", () => {
  const old = justBefore("ALTER TABLE dishes ADD COLUMN rating");
  const unknown = {
    mood: "happy",
    dishRatings: [
      { dish: "Ramen", rating: "loved" },
      { dish: "Tea", rating: "superb" },
      { dish: "Taken off", rating: "ok" },
      "nonsense",
      { dish: "Cake", rating: "not-again" },
    ],
  };
  old.exec(`INSERT INTO places (id, name, kind) VALUES ('a', 'Test Café', 'Coffee');
    INSERT INTO visits (id, place_id, visited_on, score, would_go_back, unknown) VALUES
      ('v', 'a', '2026-01-02', 7, 0, '${JSON.stringify(unknown)}'),
      ('w', 'a', '2026-01-01', 7, 1, '{}'),
      ('x', 'a', '2025-01-01', 7, NULL, '{"dishRatings":"none"}');
    INSERT INTO dishes (visit_id, position, name) VALUES ('v', 0, 'Ramen'), ('v', 1, 'Tea'),
      ('v', 2, 'Cake'), ('w', 0, 'Ramen'), ('x', 0, 'Ramen');
    INSERT INTO account_here VALUES (1, 'sam', 7);`);
  jest.isolateModules(() => {
    openWith(old);
    const { readRecords } = require("../src/records") as typeof Records;
    const visit = (id: string) => readRecords().visits.find((one) => one.id === id);
    expect(visit("v")).toMatchObject({
      dishes: ["Ramen", "Tea", "Cake"],
      dishRatings: [
        { dish: "Ramen", rating: "loved" },
        { dish: "Cake", rating: "not-again" },
      ],
    });
    expect(visit("w")).toMatchObject({ dishRatings: [] });
    expect(visit("x")).toMatchObject({ dishRatings: [] });
  });
  expect(old.prepare("SELECT unknown FROM visits WHERE id = 'v'").all()).toEqual([
    { unknown: '{"mood":"happy"}' },
  ]);
  expect(old.prepare("SELECT seen FROM account_here").all()).toEqual([{ seen: 0 }]);
});

it("deletes the answers to a question it no longer asks, and nothing else", () => {
  const old = justBefore("DROP COLUMN would_go_back");
  const draft = { layout: 1, visit: { note: "Hm", wouldGoBack: true } };
  old.exec(`INSERT INTO places (id, name, kind) VALUES ('a', 'Test Café', 'Coffee');
    INSERT INTO visits (id, place_id, visited_on, score, would_go_back, price_pence, note,
        note_shared, lists, changed_at, unknown) VALUES
      ('v', 'a', '2026-01-02', 7.5, 1, 450, 'Nice', 1, '["us"]', 5, '{"mood":"happy"}'),
      ('w', 'a', '2026-01-01', 8, 0, NULL, NULL, 0, '[]', 6, '{}'),
      ('x', 'a', '2025-01-01', 9, NULL, NULL, NULL, 0, '[]', 7, '{}');
    INSERT INTO dishes (visit_id, position, name, rating) VALUES ('v', 0, 'Ramen', 'loved');
    INSERT INTO companions VALUES ('v', 0, 'Alex');
    INSERT INTO photos VALUES ('p.jpg', 'v', 0);
    INSERT INTO unsent VALUES ('w', 'visit', 6);
    INSERT INTO photo_jobs (file, job) VALUES ('p.jpg', 'send');
    INSERT INTO settings VALUES ('draft', '${JSON.stringify(draft)}'), ('look', 'light');
    INSERT INTO account_here VALUES (1, 'sam', 7);`);
  const tables = ["visits", "places", "dishes", "companions", "photos"];
  // What decides whether something is sent or asked for again is here too.
  tables.push("unsent", "photo_jobs", "account_here");
  const everything = () => tables.map((table) => old.prepare(`SELECT * FROM ${table}`).all());
  const before = everything().map((rows) =>
    rows.map((row) => ({ ...row }) as Record<string, unknown>),
  );
  for (const row of before.flat()) delete row.would_go_back;
  jest.isolateModules(() => {
    openWith(old);
    const { readRecords } = require("../src/records") as typeof Records;
    const { readStatus } = require("../src/outbox") as typeof Outbox;
    expect(readRecords().visits).toHaveLength(3);
    expect(JSON.stringify(readRecords())).not.toContain("wouldGoBack");
    expect(readStatus()).toMatchObject({ unsent: 1, photosToSend: 1 });
  });
  expect(everything()).toEqual(before);
  expect(old.prepare("SELECT * FROM settings ORDER BY name").all()).toEqual([
    { name: "draft", value: '{"layout":1,"visit":{"note":"Hm"}}' },
    { name: "look", value: "light" },
  ]);
});

describe("a step that fails", () => {
  /** Everything in the database: its version, its tables and every row. */
  const everything = (database: NodeDatabase) => {
    const tables = database
      .prepare("SELECT name, sql FROM sqlite_schema WHERE type = 'table' ORDER BY name")
      .all() as { name: string; sql: string }[];
    return {
      version: database.prepare("PRAGMA user_version").all(),
      schema: database.prepare("SELECT name, sql FROM sqlite_schema ORDER BY name").all(),
      rows: tables.map(({ name }) => [name, database.prepare(`SELECT * FROM "${name}"`).all()]),
    };
  };
  const load = (database: NodeDatabase, run?: (sql: string) => void) => {
    let problem: Error | undefined;
    jest.isolateModules(() => {
      openWith(database, run);
      problem = (require("../src/db") as typeof Database).startProblem();
    });
    return problem;
  };
  const isStep = (sql: string) => !sql.includes("PRAGMA");
  /** A diary as version 1 left it, with one visit. */
  const oldest = () => {
    const { DatabaseSync } = jest.requireActual("node:sqlite");
    const steps: string[] = [];
    load(new DatabaseSync(":memory:"), (sql) => {
      if (isStep(sql)) steps.push(sql);
    });
    const database: NodeDatabase = new DatabaseSync(":memory:");
    database.exec(`${steps[0]}
      INSERT INTO places (id, name, kind) VALUES ('a', 'Test Café', 'Coffee');
      INSERT INTO visits (id, place_id, visited_on, score, had, note)
        VALUES ('v', 'a', '2026-01-02', 7, 'Ramen', 'Nice');
      PRAGMA user_version = 1;`);
    return { database, count: steps.length };
  };

  it("changes nothing, wherever it stops, and the next start carries on from there", () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    const { count } = oldest();
    expect(count).toBeGreaterThan(10);
    for (let failing = 0; failing < count - 1; failing += 1) {
      const { database } = oldest();
      let done = 0;
      let before: unknown;
      const problem = load(database, (sql) => {
        if (isStep(sql) && done++ === failing) {
          // As it was before this step began. All of the step is then done, and it still fails.
          before = everything(database);
          database.exec(sql);
          throw new Error("the phone is full");
        }
        database.exec(sql);
      });
      expect(problem?.message).toBe("the phone is full");
      expect(everything(database)).toEqual(before);
      expect(database.prepare("PRAGMA user_version").all()).toEqual([
        { user_version: failing + 1 },
      ]);

      expect(load(database)).toBeUndefined();
      expect(database.prepare("PRAGMA user_version").all()).toEqual([{ user_version: count }]);
      expect(database.prepare("SELECT score, note FROM visits").all()).toEqual([
        { score: 7, note: "Nice" },
      ]);
      expect(database.prepare("SELECT name FROM dishes").all()).toEqual([{ name: "Ramen" }]);
    }
  });
});
