import { act, fireEvent, screen } from "@testing-library/react-native";
import Constants from "expo-constants";
import { File, Paths } from "expo-file-system";
import { renderRouter } from "expo-router/testing-library";
import { Alert } from "react-native";
import { openDiary } from "../src/db";
import { describeError, type watchForErrors } from "../src/last-error";
import * as Outbox from "../src/outbox";

const bundle = "/var/containers/Bundle/Application/1B2C-SAM/TasteDiary.app/main.jsbundle";
/** An error as the phone makes it, with its message at the start of its stack. */
function phoneError(message: string, extra: object = {}) {
  const error = new TypeError(message);
  error.stack = [
    `TypeError: ${message}`,
    `    at insertRecord (address at ${bundle}:1:48213)`,
    `    at anonymous (address at ${bundle}:1:99)`,
    `    at forEach (native)`,
    `    at new Thing (address at ${bundle}:1:7)`,
    `    at address at ${bundle}:2:5`,
  ].join("\n");
  return Object.assign(error, extra);
}
const steps = ["insertRecord 1:48213", "anonymous 1:99", "Thing 1:7", "2:5"];

let alert: jest.SpyInstance<void, Parameters<typeof Alert.alert>>;
const press = (name: string) => fireEvent.press(screen.getByRole("button", { name }));
const answer = (text: string) =>
  act(async () => alert.mock.lastCall?.[2]?.find((one) => one.text === text)?.onPress?.());
const kept = () => new File(Paths.cache, "last-error.txt");
/** As if the app closed because of this, before this start. */
const closedBy = (error: Error) => kept().writeSync(describeError(error));
let sent: { message: string; email: string }[];

beforeEach(() => {
  Constants.expoConfig!.version = "1.30.0";
  sent = [];
  if (kept().exists) kept().delete();
  alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  jest.spyOn(globalThis, "fetch").mockImplementation(async (address, options) => {
    if (!String(address).endsWith("/contact")) throw new Error("no signal");
    sent.push(JSON.parse(String(options?.body)));
    return new Response(null, { status: 204 });
  });
});
afterEach(() => {
  jest.restoreAllMocks();
});

describe("what is kept of an error", () => {
  it("is its kind, where it was, and the versions", () => {
    const code = "ERR_INTERNAL_SQLITE_ERROR";
    const [kind, versions, ...rest] = describeError(phoneError("Oh no", { code })).split("\n");
    expect(kind).toBe(`TypeError ${code}`);
    expect(versions).toMatch(/^TasteDiary 1\.30\.0, iOS (unknown|[\d.]+)$/);
    expect(rest).toEqual(steps);
  });

  const secrets = [
    "Dinner with Priya at Test Café",
    "priya@example.com",
    "/var/mobile/Containers/Data/Priya/Documents/photos/priya.jpg",
    // A note with lines that look like steps.
    `Lovely\n    at Priya (address at ${bundle}:1:2)\nTest Café at 12:30:15`,
  ];
  it.each(secrets)("is never its words: %s", (secret) => {
    const known = /^TypeError\nTasteDiary 1\.30\.0, iOS (unknown|[\d.]+)$/;
    const [kind, versions, ...rest] = describeError(phoneError(secret)).split("\n");
    expect(`${kind}\n${versions}`).toMatch(known);
    expect(rest).toEqual(steps);
    // Nor in any of its other parts.
    const odd = { name: secret, code: secret, cause: secret, place: secret };
    expect(describeError(phoneError(secret, odd))).not.toMatch(/priya|café|sam|example|\//i);
  });

  it("leaves the steps out when the message can't be told apart from them", () => {
    const error = phoneError(secrets[3]!);
    error.message = "changed later";
    expect(describeError(error).split("\n")).toHaveLength(2);
    error.message = "";
    expect(describeError(error).split("\n")).toHaveLength(2);
  });

  it("copes with anything that can be thrown", () => {
    for (const thrown of ["Test Café", undefined, null, 7, { stack: 7 }, []]) {
      expect(describeError(thrown)).toMatch(/^Error\nTasteDiary 1\.30\.0, iOS (unknown|[\d.]+)$/);
    }
  });

  it("is short", () => {
    const error = phoneError("Oh no");
    error.stack += `\n    at a (address at ${bundle}:1:1)`.repeat(500);
    expect(describeError(error).split("\n")).toHaveLength(22);
  });
});

it("notes an error that closes the app, and still lets it close", () => {
  const before = jest.fn();
  const set = jest.fn();
  const phone = globalThis as unknown as { ErrorUtils: object };
  const { ErrorUtils: real } = phone;
  phone.ErrorUtils = { getGlobalHandler: () => before, setGlobalHandler: set };
  // It has a phone of its own, so its files are looked for there.
  let noted!: () => number;
  jest.isolateModules(() => {
    const files = require("expo-file-system") as { File: typeof File; Paths: typeof Paths };
    noted = () => Number(new files.File(files.Paths.cache, "last-error.txt").exists);
    (require("../src/last-error") as { watchForErrors: typeof watchForErrors }).watchForErrors();
  });
  phone.ErrorUtils = real;
  const hear = set.mock.lastCall![0] as (error: unknown, isFatal?: boolean) => void;
  hear(phoneError("one"), false);
  expect(before).toHaveBeenCalledTimes(1);
  expect(noted()).toBe(0);
  hear(phoneError("two"), true);
  expect(before).toHaveBeenCalledTimes(2);
  expect(noted()).toBe(1);
});

describe("at the next start", () => {
  it("says nothing when nothing went wrong", async () => {
    await renderRouter("./src/app", { initialUrl: "/" });
    expect(alert).not.toHaveBeenCalled();
  });

  it("sends the details only after a yes and a tap on send, and shows them first", async () => {
    closedBy(phoneError("Dinner with Priya"));
    await renderRouter("./src/app", { initialUrl: "/" });
    expect(alert.mock.lastCall?.[0]).toBe("Something went wrong last time");
    await answer("Report problem");
    expect(screen).toHavePathname("/contact");
    expect(screen.getByText(/insertRecord 1:48213/)).toBeOnTheScreen();
    expect(sent).toEqual([]);
    await fireEvent.changeText(screen.getByLabelText("Your email"), "alex@example.com");
    await press("Send message");
    expect(sent).toHaveLength(1);
    expect(sent[0]!.message).toMatch(
      /^\(No message\)\n\nDetails of the problem:\nTypeError\nTasteDiary 1\.30\.0/,
    );
    expect(sent[0]!.message).not.toContain("Priya");
  });

  it("leaves them out when the switch is turned off", async () => {
    closedBy(phoneError("Oh no"));
    await renderRouter("./src/app", { initialUrl: "/" });
    await answer("Report problem");
    await fireEvent(screen.getByLabelText("Send details of the problem"), "valueChange", false);
    await fireEvent.changeText(screen.getByLabelText("Your email"), "alex@example.com");
    expect(screen.getByRole("button", { name: "Send message" })).toBeDisabled();
    await fireEvent.changeText(screen.getByLabelText("Message"), "It closed.");
    await press("Send message");
    expect(sent[0]!.message).toBe("It closed.");
  });

  it("forgets them after a no", async () => {
    closedBy(phoneError("Oh no"));
    await renderRouter("./src/app", { initialUrl: "/" });
    await answer("Not now");
    expect(kept().exists).toBe(false);
    await screen.unmount();
    alert.mockClear();
    await renderRouter("./src/app", { initialUrl: "/" });
    expect(alert).not.toHaveBeenCalled();
    expect(sent).toEqual([]);
  });
});

it("notes a screen that broke, for the next start", async () => {
  jest.spyOn(Outbox, "useStatus").mockImplementation(() => {
    throw phoneError("Test Café");
  });
  await renderRouter("./src/app", { initialUrl: "/settings" });
  expect(kept().textSync()).toContain("insertRecord 1:48213");
  expect(kept().textSync()).not.toContain("Café");
  // Not at this start: they have just seen it happen.
  expect(alert).not.toHaveBeenCalled();
});

it("offers the details of a diary that doesn't open, and leaves them out until asked", async () => {
  const sqlite = require("expo-sqlite") as typeof import("expo-sqlite");
  const broken = jest.spyOn(sqlite, "openDatabaseSync").mockImplementation(() => {
    throw phoneError("Test Café");
  });
  await act(async () => openDiary());
  await renderRouter("./src/app", { initialUrl: "/" });
  await press("Send us a message");
  await fireEvent.changeText(screen.getByLabelText("Your email"), "alex@example.com");
  expect(screen.queryByText(/insertRecord/)).toBeNull();
  expect(screen.getByRole("button", { name: "Send message" })).toBeDisabled();
  await fireEvent(screen.getByLabelText("Send details of the problem"), "valueChange", true);
  await press("Send message");
  expect(sent[0]!.message).toContain("insertRecord 1:48213");
  expect(sent[0]!.message).not.toContain("Café");
  broken.mockRestore();
  openDiary();
});
