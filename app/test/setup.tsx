// The real map needs a phone, so tests get a plain view in its place.
jest.mock("@maplibre/maplibre-react-native", () => {
  const { View } = jest.requireActual("react-native");
  return { Map: View, Camera: () => null };
});

// The phone's database also needs a phone. Node has a real SQLite, so tests run the same SQL.
jest.mock("expo-sqlite", () => {
  const { DatabaseSync } = jest.requireActual("node:sqlite");
  return {
    openDatabaseSync: () => {
      const real = new DatabaseSync(":memory:");
      return {
        execSync: (sql: string) => real.exec(sql),
        runSync: (sql: string, values: unknown[] = []) => real.prepare(sql).run(...values),
        getAllSync: (sql: string, values: unknown[] = []) => real.prepare(sql).all(...values),
        withTransactionSync: (task: () => void) => {
          real.exec("BEGIN");
          try {
            task();
            real.exec("COMMIT");
          } catch (error) {
            real.exec("ROLLBACK");
            throw error;
          }
        },
      };
    },
  };
});
