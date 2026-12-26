import app from "../app.json";

const real = __DEV__;
afterEach(() => {
  Object.assign(globalThis, { __DEV__: real });
  delete process.env.EXPO_PUBLIC_SERVER;
});

/** The addresses, as a build for people or for development would have them. */
function addresses(isDevelopment: boolean): typeof import("../src/server") {
  Object.assign(globalThis, { __DEV__: isDevelopment });
  let found: typeof import("../src/server") | undefined;
  jest.isolateModules(() => {
    found = require("../src/server");
  });
  return found!;
}

const places = "https://tastediary.lucasggomees.workers.dev";

it("uses our own address for people, except for the map, which is recorded nowhere", () => {
  expect(addresses(false)).toEqual({
    serverAddress: "https://tastediary.lucasgomes.dev",
    placesAddress: places,
  });
  // The phone opens the app for exactly the address that invitations are made with.
  expect(app.expo.ios.associatedDomains).toEqual(["applinks:tastediary.lucasgomes.dev"]);
});

it("uses the test server for everything in development, or the one it is told", () => {
  const test = "https://tastediary-staging.lucasggomees.workers.dev";
  expect(addresses(true)).toEqual({ serverAddress: test, placesAddress: test });
  process.env.EXPO_PUBLIC_SERVER = "http://localhost:8787";
  expect(new Set(Object.values(addresses(false)))).toEqual(new Set(["http://localhost:8787"]));
});
