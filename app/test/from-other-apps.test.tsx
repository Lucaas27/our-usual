import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { clearSharedPayloads, getSharedPayloads } from "expo-sharing";
import { dismissBrowser, openBrowserAsync } from "expo-web-browser";
import { renderRouter } from "expo-router/testing-library";
import { Alert, AppState, Linking } from "react-native";
import { redirectSystemPath } from "../src/app/+native-intent";
import { db } from "../src/db";
import { saveDraft } from "../src/draft";
import { readShared } from "../src/from-other-apps";
import { reloadPlaces, saveWant } from "../src/places";
import { readRecords } from "../src/records";
import { isWebLink, longestLink } from "../src/web-link";

const page = "https://www.instagram.com/p/made-up/?igsh=abc";
const url = (value: string) => ({ shareType: "url" as const, value });
const text = (value: string) => ({ shareType: "text" as const, value });

/** Another app leaves this on the phone, until the app has read it. */
function share(...payloads: (ReturnType<typeof url> | ReturnType<typeof text>)[]) {
  jest.mocked(getSharedPayloads).mockReturnValue(payloads);
}
const press = async (name: string | RegExp) =>
  fireEvent.press(await screen.findByRole("button", { name }));
const open = (initialUrl = "/") => renderRouter("./src/app", { initialUrl });
const search = () => screen.findByLabelText("Where do you want to go?");

beforeEach(() => {
  db.execSync("DELETE FROM visits; DELETE FROM wants; DELETE FROM places;");
  reloadPlaces();
  jest.mocked(clearSharedPayloads).mockImplementation(() => share());
  jest.mocked(openBrowserAsync).mockClear();
  share();
});
afterEach(() => jest.restoreAllMocks());

describe("what was shared", () => {
  it.each([
    ["a page", [url(page)], { link: page }],
    ["a page and a name", [text("Test Bakery"), url(page)], { text: "Test Bakery", link: page }],
    [
      "a name, an address and a link in one text",
      [text("Test Bakery\n1 Example St\nhttps://maps.app.goo.gl/abc")],
      { text: "Test Bakery", link: "https://maps.app.goo.gl/abc" },
    ],
    [
      "a link at the end of a sentence",
      [text("Look at (https://example.com/buns).")],
      { text: "Look at", link: "https://example.com/buns" },
    ],
    ["only words", [text("  Test Bakery ")], { text: "Test Bakery" }],
    ["a long caption", [text("Buns ".repeat(20)), url(page)], { link: page }],
    [
      "a place in Google Maps",
      [url("https://www.google.com/maps/place/Test+Caf%C3%A9/@53.4,-2.2,17z")],
      {
        text: "Test Café",
        link: "https://www.google.com/maps/place/Test+Caf%C3%A9/@53.4,-2.2,17z",
      },
    ],
    [
      "a place in Apple Maps",
      [url("https://maps.apple.com/place?name=Test%20Pub&coordinate=53.4,-2.2")],
      {
        text: "Test Pub",
        link: "https://maps.apple.com/place?name=Test%20Pub&coordinate=53.4,-2.2",
      },
    ],
    [
      "a place in Apple Maps, before its short link",
      [
        url("https://maps.apple.com/place?name=Fish%20%26%20Chips%20%2B&coordinate=53.4,-2.2"),
        url("https://maps.apple/p/madeup"),
      ],
      {
        text: "Fish & Chips +",
        link: "https://maps.apple.com/place?name=Fish%20%26%20Chips%20%2B&coordinate=53.4,-2.2",
      },
    ],
    [
      "a pin without a name",
      [url("https://maps.apple.com/?q=53.4,-2.2")],
      { link: "https://maps.apple.com/?q=53.4,-2.2" },
    ],
    [
      "a restaurant's own page, with its title",
      [url("https://www.testcafe.com/leeds"), text("Brunch in Leeds | Test Café - Home")],
      { text: "Brunch in Leeds", link: "https://www.testcafe.com/leeds" },
    ],
    [
      "a restaurant's own page, by its address",
      [url("https://www.test-bakery.co.uk/"), text("Fresh bread in Leeds | Test Bakery")],
      { text: "Test Bakery", link: "https://www.test-bakery.co.uk/" },
    ],
    [
      "a page on a big website",
      [
        url("https://www.tripadvisor.co.uk/Restaurant-1"),
        text("Test-Bakery, Leeds - Menu - Tripadvisor"),
      ],
      { text: "Test-Bakery, Leeds", link: "https://www.tripadvisor.co.uk/Restaurant-1" },
    ],
    ["something that could open another app", [url("tel:123"), url("javascript:alert(1)")], {}],
    ["a file", [{ shareType: "file" as const, value: "file:///menu.pdf" }], {}],
  ])("is read from %s", (_, payloads, expected) => {
    expect(readShared(payloads)).toEqual({ text: undefined, link: undefined, ...expected });
  });

  it("is only ever a web page of a sensible length", () => {
    expect(isWebLink("http://example.com")).toBe(true);
    for (const bad of ["example.com", "ftp://example.com", "https://", "https://a b.com", 4]) {
      expect(isWebLink(bad)).toBe(false);
    }
    const long = `https://example.com/${"a".repeat(longestLink)}`;
    expect(isWebLink(long)).toBe(false);
    expect(isWebLink(long.slice(0, longestLink))).toBe(true);
  });
});

it("opens a place to try with what was shared, without signal, and keeps the page", async () => {
  share(text("Test Bakery"), url(page));
  await open();
  expect(await search()).toHaveProp("value", "Test Bakery");
  expect(clearSharedPayloads).toHaveBeenCalled();
  expect(screen.getByText("instagram.com")).toBeOnTheScreen();
  await press("Add “Test Bakery” by hand");
  await press("Bakery");
  await press("Save place");
  expect(readRecords().wants).toMatchObject([{ link: page }]);
  // Nothing opened the page before someone asked for it.
  expect(openBrowserAsync).not.toHaveBeenCalled();

  const { placeId } = readRecords().wants[0]!;
  await screen.unmount();
  await open(`/place/${placeId}`);
  await fireEvent.press(screen.getByRole("link", { name: "Where I saw this, instagram.com" }));
  expect(openBrowserAsync).toHaveBeenCalledWith(page, expect.anything());
});

it.each([
  "https://example.com/a%20b?name=Fish%20%26%20Chips&at=50%25",
  "https://example.com/a+b?c=%2B#d",
])("keeps %s exactly as it was", async (link) => {
  share(text("100% Test %20 + Bakery"), url(link));
  await open();
  expect(await search()).toHaveProp("value", "100% Test %20 + Bakery");
  await press("Add “100% Test %20 + Bakery” by hand");
  await press("Bakery");
  await press("Save place");
  expect(readRecords().wants).toMatchObject([{ link }]);
});

it("can leave the page out", async () => {
  share(text("Test Bakery"), url(page));
  await open();
  await search();
  await press("Remove the link");
  expect(screen.queryByText("instagram.com")).toBeNull();
  await press("Add “Test Bakery” by hand");
  await press("Bakery");
  await press("Save place");
  expect(readRecords().wants[0]!.link).toBeUndefined();
});

it("takes it while the app is already open, once, and closes a web page that is in the way", async () => {
  // Without the listeners of the tests before this one.
  const listen = jest.spyOn(AppState, "addEventListener").mockClear();
  const hear = jest.spyOn(Linking, "addEventListener").mockClear();
  await open();
  await screen.findByText("Where did you last eat or drink?");
  share(url(page));
  const heard = hear.mock.calls.filter(([type]) => type === "url").map(([, tell]) => tell);
  const back = listen.mock.calls.filter(([type]) => type === "change").map(([, tell]) => tell);
  await act(async () => {
    for (const tell of heard) tell({ url: "tastediary://expo-sharing" });
    for (const tell of back) tell("active");
  });
  await waitFor(() => expect(screen).toHavePathname("/want"));
  expect(dismissBrowser).toHaveBeenCalled();
  expect(screen.getAllByText("instagram.com")).toHaveLength(1);
  await press("Close");
  expect(screen).toHavePathname("/");
});

it("goes before the question about a visit, which waits until the place is done", async () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  saveDraft({
    start: {},
    choice: { step: "found", place: { name: "Test Café", kind: "Coffee" } },
    placeName: "Test Café",
    visit: {
      dishes: [],
      price: "",
      visitedOn: "2026-12-25",
      people: [],
      note: "",
      ticked: [],
      photos: [],
    },
  });
  share(url(page));
  await open();
  await search();
  expect(alert).not.toHaveBeenCalled();
  await press("Close");
  await waitFor(() => expect(alert.mock.lastCall?.[0]).toBe("Continue your visit?"));
});

it("starts as usual when what was shared can't be read", async () => {
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  jest.mocked(getSharedPayloads).mockImplementation(() => {
    throw new Error("no group");
  });
  await open();
  expect(screen).toHavePathname("/");
  jest.mocked(getSharedPayloads).mockReset();
});

it("treats the share sheet's address as no screen, and leaves every other address alone", () => {
  const address = "tastediary://expo-sharing";
  expect(redirectSystemPath({ path: address, initial: true })).toBe("/");
  expect(redirectSystemPath({ path: address, initial: false })).toBeNull();
  for (const path of ["tastediary://join#abc", "/place/expo-sharing"]) {
    expect(redirectSystemPath({ path, initial: true })).toBe(path);
  }
});

it("never keeps something that isn't a web page", () => {
  saveWant({ name: "Test Bakery", kind: "Bakery", link: "tel:123" });
  expect(readRecords().wants[0]!.link).toBeUndefined();
});
