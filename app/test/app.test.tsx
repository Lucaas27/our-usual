import { File, Paths } from "expo-file-system";
import { act, fireEvent, screen } from "@testing-library/react-native";
import { renderRouter } from "expo-router/testing-library";
import { AccessibilityInfo, Alert, AppState, Dimensions } from "react-native";
import { fireGestureHandler, getByGestureTestId } from "react-native-gesture-handler/jest-utils";
import { db } from "../src/db";
import { dayName, reloadPlaces, saveVisit, saveWant, today } from "../src/places";

const open = (initialUrl: string) => renderRouter("./src/app", { initialUrl });
const press = async (name: string) => fireEvent.press(await screen.findByRole("button", { name }));
/** Slides a finger this far across the calendar. To the right goes back in time. */
const swipeMonth = async (across: number) =>
  act(() =>
    fireGestureHandler(
      getByGestureTestId("month-swipe"),
      [0, across / 2, across].map((translationX) => ({ translationX })),
    ),
  );

beforeEach(() => {
  db.execSync("DELETE FROM visits; DELETE FROM wants; DELETE FROM places;");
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
  expect(screen.queryByText("What I had")).toBeNull();
  await fireEvent.changeText(screen.getByLabelText("Where did you go?"), " Test Noodle Bar ");
  await press("Add “Test Noodle Bar” by hand");
  expect(screen.getByRole("button", { name: "Choose what kind of place" })).toBeDisabled();
  await press("Restaurant");
  await press("Next");
  expect(screen.getByRole("button", { name: "Pick a score to save" })).toBeOnTheScreen();
  // A whole number first, then its tenths. The cup goes back to whole numbers.
  await press("7");
  await press("7.4");
  expect(screen.getByRole("button", { name: "7.4" })).toBeSelected();
  await press("7.4");
  await press("9");
  await press("9.2");
  expect(screen.queryByText("Would I go back?")).toBeNull();
  await press("Add a dish");
  await fireEvent.changeText(screen.getByLabelText("Dish"), "Miso ramen");
  await fireEvent(screen.getByLabelText("Dish"), "submitEditing", {
    nativeEvent: { text: "Miso ramen" },
  });
  await press("Loved it");
  await fireEvent.changeText(screen.getByLabelText("Dish"), "Tea");
  await fireEvent(screen.getByLabelText("Dish"), "submitEditing", {
    nativeEvent: { text: "Tea" },
  });
  await press("Add without rating");
  // The one in the sheet, not the one on the form behind it.
  await fireEvent.press(screen.getAllByRole("button", { name: "Remove Tea" }).at(-1)!);
  // Still being typed when Done is tapped.
  await fireEvent.changeText(screen.getByLabelText("Dish"), "Gyoza");
  await press("Done");
  await press("Not again");
  await fireEvent.changeText(screen.getByLabelText("Price"), "lots");
  expect(screen.getByRole("button", { name: "Check the price to save" })).toBeDisabled();
  await fireEvent.changeText(screen.getByLabelText("Price"), "12.5");
  await fireEvent.changeText(screen.getByLabelText("Note for future me"), "Sit at the counter");
  await press("Save visit");

  expect(screen).toHavePathname("/");
  expect(screen.getByRole("tab", { name: "Been" })).toHaveAccessibilityValue({ text: "1 place" });
  expect(screen.getByText("Today\nMiso ramen, Gyoza")).toBeOnTheScreen();
  await fireEvent.press(screen.getAllByText("Test Noodle Bar")[0]!);
  expect(await screen.findByRole("button", { name: "Miso ramen, Loved it" })).toBeOnTheScreen();
  expect(screen.getByRole("button", { name: "Gyoza, Not again" })).toBeOnTheScreen();
  expect(screen.getByText("£12.50")).toBeOnTheScreen();
  expect(screen.getByText("Sit at the counter")).toBeOnTheScreen();
  expect(screen.getAllByRole("image", { name: "9.2 out of 10" })).toHaveLength(2);
});

it("keeps your answers when you change the place, and asks about the new one afresh", async () => {
  await open("/log");
  const byHand = async (name: string) => {
    await fireEvent.changeText(screen.getByLabelText("Name of the place"), name);
    await press("Bakery");
    await press("Next");
  };
  await press("Add a place by hand");
  await byHand("Test Bakery");
  await press("8");
  await press("Kind of place, Bakery");
  await press("Coffee");
  // With no photo, the drawing at the top follows the kind.
  expect(
    screen.getByTestId("drawing of Coffee", { includeHiddenElements: true }),
  ).toBeOnTheScreen();
  await press("Change place");
  await byHand("Another Test Bakery");
  expect(screen.getByRole("button", { name: "8" })).toBeSelected();
  expect(screen.getByRole("button", { name: "Kind of place, Bakery" })).toBeOnTheScreen();
  await press("Save visit");
  expect(db.getAllSync("SELECT name, kind FROM places")).toEqual([
    { name: "Another Test Bakery", kind: "Bakery" },
  ]);
});

it("scores by sliding along the numbers, whole ones first and then tenths", async () => {
  saveVisit({ place: { name: "Test Café", kind: "Coffee" }, score: 6 });
  const [{ id }] = db.getAllSync("SELECT id FROM places") as [{ id: string }];
  await open(`/log?placeId=${id}`);
  const { width } = Dimensions.get("window");
  /** Where the number at this place, from 0 to 9, is on the screen. */
  const at = (index: number) => ({ absoluteX: 40 + (index * (width - 80)) / 9 });
  const slide = async (...places: number[]) =>
    act(() => fireGestureHandler(getByGestureTestId("score-slide"), places.map(at)));
  await slide(2, 5, 7);
  // The whole number is 8, so the same places now stand for its tenths.
  expect(screen.getByRole("button", { name: "8" })).toBeSelected();
  await slide(0, 4);
  expect(screen.getByRole("button", { name: "8.4" })).toBeSelected();
  await press("Save visit");
  expect(db.getAllSync("SELECT score FROM visits ORDER BY score")).toEqual([
    { score: 6 },
    { score: 8.4 },
  ]);
});

it("scores with a tap beside the numbers, by the nearest one", async () => {
  saveVisit({ place: { name: "Test Café", kind: "Coffee" }, score: 6 });
  const [{ id }] = db.getAllSync("SELECT id FROM places") as [{ id: string }];
  await open(`/log?placeId=${id}`);
  const { width } = Dimensions.get("window");
  const tapAt = (pageX: number) =>
    fireEvent.press(screen.getByTestId("score-row"), { nativeEvent: { pageX } });
  await tapAt(2);
  expect(screen.getByRole("button", { name: "1" })).toBeSelected();
  // The whole number is 1, so the same row now stands for its tenths.
  await tapAt(width - 2);
  expect(screen.getByRole("button", { name: "1.9" })).toBeSelected();
});

it("saves nothing while there is no score", async () => {
  saveVisit({ place: { name: "Test Café", kind: "Coffee" }, score: 6 });
  const [{ id }] = db.getAllSync("SELECT id FROM places") as [{ id: string }];
  await open(`/log?placeId=${id}`);
  expect(screen.getByText("Coffee")).toBeOnTheScreen();
  expect(screen.getByRole("button", { name: "Kind of place, Coffee" })).toBeOnTheScreen();
  await press("Pick a score to save");
  expect(db.getAllSync("SELECT score FROM visits")).toEqual([{ score: 6 }]);
});

it("logs a visit for an earlier day, and never for one still to come", async () => {
  jest.useFakeTimers({
    now: new Date(2026, 2, 10, 12),
    doNotFake: ["setTimeout", "setInterval", "setImmediate"],
  });
  saveVisit({ place: { name: "Test Café", kind: "Coffee" }, score: 6 });
  await open("/");
  await fireEvent.press((await screen.findAllByText("Test Café"))[0]!);
  await press("Log a visit");
  await press("8");
  await press("When, Today");
  expect(screen.getByRole("button", { name: dayName("2026-03-11") })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Next month" })).toBeDisabled();
  // Every month is as tall as one of six weeks, so the buttons stay under the finger.
  const spare = () => screen.queryByTestId("spare-weeks")?.props.style.height ?? 0;
  expect(spare()).toBe(0);
  await press("Previous month");
  expect(spare()).toBe(46);
  await press("Next month");
  // There is no month after this one to swipe to.
  await swipeMonth(-200);
  await swipeMonth(200);
  await press(dayName("2026-02-28"));
  await press(`When, ${dayName("2026-02-28", "short")}`);
  await press("Yesterday");
  await press("Save visit");
  jest.useRealTimers();
  expect(db.getAllSync("SELECT visited_on FROM visits ORDER BY visited_on")).toEqual([
    { visited_on: "2026-03-09" },
    { visited_on: "2026-03-10" },
  ]);
});

it("says who was there, offering the people from earlier visits first", async () => {
  const place = { name: "Test Café", kind: "Coffee" as const };
  saveVisit({ place, score: 6, visitedOn: "2020-01-01", people: ["Alex", "Priya"] });
  await open("/");
  await fireEvent.press((await screen.findAllByText("Test Café"))[0]!);
  await press("Log a visit");
  await press("8");
  await press("With, Add people");
  const person = (name: string) => screen.getByRole("checkbox", { name });
  await fireEvent.press(person("Priya"));
  const name = screen.getByLabelText("Add a name");
  await fireEvent.changeText(name, "Sam");
  await fireEvent(name, "submitEditing", { nativeEvent: { text: "Sam" } });
  expect(person("Sam")).toBeChecked();
  // The same person, however it's typed, and Done counts as adding.
  await fireEvent.changeText(name, " alex ");
  await press("Done");
  await press("With, Priya, Sam, Alex");
  await fireEvent.press(person("Sam"));
  await press("Done");
  await press("Save visit");
  expect(await screen.findByText("With Priya and Alex")).toBeOnTheScreen();
});

it("changes a visit, starting from everything it has", async () => {
  saveVisit({
    place: { name: "Test Café", kind: "Coffee" },
    score: 6.5,
    visitedOn: "2020-01-02",
    dishes: ["Tea"],
    people: ["Alex"],
    pricePence: 300,
    note: "Too loud",
  });
  await open("/");
  await fireEvent.press((await screen.findAllByText("Test Café"))[0]!);
  await press(`Edit visit, ${dayName("2020-01-02")}`);
  expect(screen.getByRole("button", { name: "6.5" })).toBeSelected();
  expect(screen.getByLabelText("Price").props.value).toBe("£3.00");
  expect(screen.getByRole("button", { name: "With, Alex" })).toBeOnTheScreen();
  await press("6.8");
  await press("Remove Tea");
  await fireEvent.changeText(screen.getByLabelText("Price"), "");
  await fireEvent.changeText(screen.getByLabelText("Note for future me"), "Quiet upstairs");
  await press("Save changes");
  expect(await screen.findByText("Quiet upstairs")).toBeOnTheScreen();
  expect(db.getAllSync("SELECT score, visited_on, price_pence FROM visits")).toEqual([
    { score: 6.8, visited_on: "2020-01-02", price_pence: null },
  ]);
  expect(db.getAllSync("SELECT * FROM dishes")).toEqual([]);
});

it("shows what you order most, and how long there was between visits", async () => {
  const place = { name: "Test Café", kind: "Coffee" as const };
  saveVisit({ place, score: 6, visitedOn: "2020-01-01", dishes: ["Tea", "Cake"] });
  saveVisit({ place, score: 7, visitedOn: "2020-01-06", dishes: ["Toast", "tea"] });
  await open("/");
  await press("Rating");
  await fireEvent.press((await screen.findAllByText("Test Café"))[0]!);
  const ordered = await screen.findAllByLabelText(/, \d times?$/);
  expect(ordered.map((dish) => dish.props.accessibilityLabel)).toEqual([
    "tea, 2 times",
    "Toast, 1 time",
    "Cake, 1 time",
  ]);
  expect(screen.getByLabelText("First visit, 1 Jan 2020")).toBeOnTheScreen();
  expect(screen.getByLabelText("Last visit, 6 Jan 2020")).toBeOnTheScreen();
  expect(screen.getByText("5 days earlier")).toBeOnTheScreen();
});

it("says so when a visit isn't there to change", async () => {
  await open("/visit/nowhere");
  expect(await screen.findByText("This visit isn’t on your list")).toBeOnTheScreen();
});

it("adds another visit from the place's page without asking for the place again", async () => {
  saveVisit({ place: { name: "Test Café", kind: "Coffee" }, score: 6, visitedOn: "2026-01-02" });
  await open("/");
  await fireEvent.press((await screen.findAllByText("Test Café"))[0]!);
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
  await fireEvent.press(await screen.findByText("Test Café"));
  expect(screen.getByRole("button", { name: "Change place" })).toBeOnTheScreen();
});

it("keeps what you typed when saving fails", async () => {
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  saveVisit({ place: { name: "Test Café", kind: "Coffee" }, score: 6 });
  await open("/");
  await fireEvent.press((await screen.findAllByText("Test Café"))[0]!);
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
  expect(screen.getByRole("link", { name: /OpenStreetMap/ })).toBeOnTheScreen();
});

it("says so when a place isn't on the list", async () => {
  await open("/place/nowhere");
  expect(await screen.findByText("This place isn’t on your list")).toBeOnTheScreen();
});

const openWants = async () => {
  await open("/");
  await fireEvent.press(await screen.findByRole("tab", { name: "Want to try" }));
};

it("adds places you want to try, newest first, and shows one on its own page", async () => {
  await openWants();
  expect(screen.getByText("Where do you want to go next?")).toBeOnTheScreen();
  saveWant({ name: "Older Test Pub", kind: "Pub or bar" });
  await press("Add a place");
  expect(screen.getByRole("button", { name: "Add a place to save" })).toBeDisabled();
  await fireEvent.changeText(screen.getByLabelText("Where do you want to go?"), "Test Bakery ");
  await press("Add “Test Bakery” by hand");
  expect(screen.getByRole("button", { name: "Choose what kind of place" })).toBeDisabled();
  await press("Bakery");
  await fireEvent.changeText(screen.getByLabelText("Note"), "Alex says get the buns");
  await press("Save place");

  expect(screen).toHavePathname("/");
  expect(screen.getByRole("tab", { name: "Want to try" })).toHaveAccessibilityValue({
    text: "2 places",
  });
  expect(
    screen.getAllByText(/^(Older Test Pub|Test Bakery)$/).map((e) => e.props.children),
  ).toEqual(["Test Bakery", "Older Test Pub"]);
  await fireEvent.press(screen.getByText("Test Bakery"));
  expect(await screen.findByText("On your want to try list")).toBeOnTheScreen();
  expect(screen.getByRole("button", { name: "Find on map" })).toBeOnTheScreen();
});

it("turns a want to try page into a visited one when you log a visit from it", async () => {
  saveWant({ name: "Test Bakery", kind: "Bakery" });
  await openWants();
  await fireEvent.press(screen.getByText("Test Bakery"));
  await press("Log a visit");
  expect(screen.getByRole("button", { name: "Change place" })).toBeOnTheScreen();
  await press("8");
  await press("Save visit");
  expect(await screen.findByText("1 visit")).toBeOnTheScreen();
  expect(screen.queryByText("On your want to try list")).toBeNull();
});

it("says so when the place you add is already in either tab", async () => {
  saveVisit({ place: { name: "Test Café", kind: "Coffee" }, score: 6 });
  saveWant({ name: "Test Bakery", kind: "Bakery" });
  await open("/want");
  await press("Add a place by hand");
  const name = screen.getByLabelText("Name of the place");
  await fireEvent.changeText(name, "test café");
  expect(screen.getByText(/already been to Test Café/)).toBeOnTheScreen();
  expect(screen.getByRole("button", { name: "Already on your list" })).toBeDisabled();
  await fireEvent.changeText(name, "test bakery");
  expect(screen.getByText(/Test Bakery is already on your want to try list/)).toBeOnTheScreen();
});

it("removes a place you want to try only after you confirm", async () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  saveWant({ name: "Test Bakery", kind: "Bakery" });
  await openWants();
  await fireEvent.press(screen.getByText("Test Bakery"));
  await press("Remove from want to try");
  expect(db.getAllSync("SELECT * FROM wants")).toHaveLength(1);
  const remove = alert.mock.calls[0]?.[2]?.find(({ text }) => text === "Remove");
  await act(async () => remove?.onPress?.());
  expect(screen).toHavePathname("/");
  expect(screen.getByText("Where do you want to go next?")).toBeOnTheScreen();
  expect(db.getAllSync("SELECT * FROM places")).toEqual([]);
});

it("deletes one visit only after you confirm, and works out the score again", async () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  const place = { name: "Test Café", kind: "Coffee" as const };
  saveVisit({ place, score: 6, visitedOn: "2020-01-02", note: "Too loud" });
  saveVisit({ place, score: 9, visitedOn: "2020-01-03", note: "Lovely" });
  await open("/");
  await press("Rating");
  await fireEvent.press((await screen.findAllByText("Test Café"))[0]!);
  await press(`Edit visit, ${dayName("2020-01-02")}`);
  await press("Delete visit");
  expect(db.getAllSync("SELECT * FROM visits")).toHaveLength(2);
  const remove = alert.mock.lastCall?.[2]?.find(({ text }) => text === "Delete");
  await act(async () => remove?.onPress?.());
  expect(screen.queryByText("Too loud")).toBeNull();
  expect(screen.getByText("Lovely")).toBeOnTheScreen();
  expect(screen.getByText("1 visit")).toBeOnTheScreen();
  expect(db.getAllSync("SELECT score FROM visits")).toEqual([{ score: 9 }]);
});

it("takes the place off the list when you delete its only visit, and says so first", async () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  saveVisit({ place: { name: "Test Café", kind: "Coffee" }, score: 6 });
  await open("/");
  await fireEvent.press((await screen.findAllByText("Test Café"))[0]!);
  await press("Edit visit, Today");
  await press("Delete visit");
  expect(alert.mock.lastCall?.[1]).toContain("Test Café will come off your list");
  const remove = alert.mock.lastCall?.[2]?.find(({ text }) => text === "Delete");
  await act(async () => remove?.onPress?.());
  expect(screen).toHavePathname("/");
  expect(screen.getByText("Where did you last eat or drink?")).toBeOnTheScreen();
  expect(db.getAllSync("SELECT * FROM places")).toEqual([]);
});

it("keeps the visit and says so when deleting fails", async () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  saveVisit({ place: { name: "Test Café", kind: "Coffee" }, score: 6 });
  await open("/");
  await fireEvent.press((await screen.findAllByText("Test Café"))[0]!);
  await press("Edit visit, Today");
  await press("Delete visit");
  const remove = alert.mock.lastCall?.[2]?.find(({ text }) => text === "Delete");
  jest.spyOn(db, "runSync").mockImplementation(() => {
    throw new Error("disk full");
  });
  await act(async () => remove?.onPress?.());
  expect(alert.mock.lastCall?.[0]).toBe("That didn’t work");
  expect(screen.getByRole("button", { name: "Save changes" })).toBeEnabled();
  expect(db.getAllSync("SELECT * FROM visits")).toHaveLength(1);
});

it("stops saying Today when the app comes back on another day", async () => {
  const listen = jest.spyOn(AppState, "addEventListener");
  saveVisit({ place: { name: "Test Café", kind: "Coffee" }, score: 6 });
  await open("/");
  expect((await screen.findAllByText("Today"))[0]!).toBeOnTheScreen();
  const tomorrow = Date.now() + 24 * 60 * 60 * 1000;
  jest.useFakeTimers({ now: tomorrow, doNotFake: ["setTimeout", "setInterval", "setImmediate"] });
  await act(async () => {
    for (const [, back] of listen.mock.calls) void back("active");
  });
  jest.useRealTimers();
  expect(screen.queryByText("Today")).toBeNull();
  expect(screen.getByText("Yesterday")).toBeOnTheScreen();
});

describe("the diary", () => {
  const cafe = { name: "Test Café", kind: "Coffee" as const };
  const texts = (pattern: RegExp) =>
    screen.getAllByText(pattern).map((element) => element.props.children as string);

  it("opens on your latest visit, then every visit by month", async () => {
    saveVisit({ place: cafe, score: 9, visitedOn: "2020-02-10", people: ["Alex", "Priya"] });
    saveVisit({
      place: { name: "Test Pub", kind: "Pub or bar" },
      score: 5,
      visitedOn: "2020-03-02",
    });
    saveVisit({ place: cafe, score: 7, visitedOn: "2020-03-01", dishes: ["Tea"], note: "Quiet" });
    await open("/");
    expect(await screen.findByText("2 March 2020")).toBeOnTheScreen();
    expect(texts(/^Test/)).toEqual(["Test Pub", "Test Pub", "Test Café", "Test Café"]);
    expect(screen.getByText("Tea")).toBeOnTheScreen();
    expect(screen.getByText("Quiet")).toBeOnTheScreen();
    expect(screen.getByText("With Alex and Priya")).toBeOnTheScreen();
    // The month of the visit at the top needs no name of its own.
    expect(texts(/2020$/)).toEqual(["2 March 2020", "February 2020"]);
    expect(screen.getByText("1 visit")).toBeOnTheScreen();
  });

  it("shows the latest visit's photo at the top, and in its row like any other", async () => {
    const picked = new File(Paths.cache, "one.heic");
    void picked.write("one");
    saveVisit({ place: cafe, score: 9, photos: [picked.uri] });
    await open("/");
    expect(await screen.findAllByText("Test Café")).toHaveLength(2);
    const pictures = screen.root!.queryAll(({ type }) => type === "Image", { includeSelf: false });
    expect(pictures).toHaveLength(2);
  });

  it("shows the drawing for its kind on a visit without a photo", async () => {
    saveVisit({ place: cafe, score: 9 });
    await open("/");
    const drawing = { includeHiddenElements: true };
    expect(await screen.findByTestId("still drawing of Coffee", drawing)).toBeOnTheScreen();
  });

  it("still ranks places, each once, under Best", async () => {
    saveVisit({ place: cafe, score: 9, visitedOn: "2020-01-01" });
    saveVisit({
      place: { name: "Test Pub", kind: "Pub or bar" },
      score: 5,
      visitedOn: "2020-01-03",
    });
    saveVisit({ place: cafe, score: 8, visitedOn: "2020-01-02" });
    await open("/");
    await press("Rating");
    expect(texts(/^Test/)).toEqual(["Test Café", "Test Café", "Test Pub"]);
    expect(screen.getAllByText("Coffee, 2 January 2020")).toHaveLength(2);
    // Again turns it round, with the lowest at the top of the screen too.
    await press("Rating, highest first");
    expect(texts(/^Test/)).toEqual(["Test Pub", "Test Pub", "Test Café"]);
    expect(screen.getByRole("button", { name: "Rating, lowest first" })).toBeSelected();
    await press("Rating, lowest first");
    expect(texts(/^Test/)).toEqual(["Test Café", "Test Café", "Test Pub"]);
    await press("Latest");
    expect(screen.getByRole("button", { name: "Rating" })).not.toBeSelected();
  });

  it("shows a month, the visits of a day, and never goes past this month", async () => {
    saveVisit({ place: cafe, score: 6 });
    const now = new Date();
    const back = new Date(now.getFullYear(), now.getMonth() - 1, 15);
    const day = today(back);
    saveVisit({ place: cafe, score: 9, visitedOn: day });
    saveVisit({ place: { name: "Test Pub", kind: "Pub or bar" }, score: 5, visitedOn: day });
    saveVisit({
      place: { name: "Test Bakery", kind: "Bakery" },
      score: 7,
      visitedOn: today(new Date(back.getFullYear(), back.getMonth(), 20)),
    });
    await open("/");
    await press("Month");
    expect(await screen.findByRole("button", { name: "Today, 1 visit" })).toBeSelected();
    expect(screen.getByRole("button", { name: "Next month" })).toBeDisabled();
    await press("Previous month");
    expect(texts(/^Test/)).toEqual(["Test Bakery"]);
    await press(`${dayName(day)}, 2 visits`);
    expect(texts(/^Test/)).toEqual(["Test Pub", "Test Café"]);
    await press("Today");
    expect(await screen.findByRole("button", { name: "Today, 1 visit" })).toBeSelected();
  });

  it("changes month by button and by swipe, also with visits in this month only", async () => {
    jest.useFakeTimers({
      now: new Date(2027, 0, 10, 12),
      doNotFake: ["setTimeout", "setInterval", "setImmediate"],
    });
    const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    saveVisit({ place: cafe, score: 6 });
    await open("/");
    await press("Month");
    expect(await screen.findByRole("header", { name: "January" })).toBeOnTheScreen();
    await press("Previous month");
    expect(screen.getByRole("header", { name: "December 2026" })).toBeOnTheScreen();
    expect(screen.getByText("Nothing logged this month.")).toBeOnTheScreen();
    expect(said).toHaveBeenLastCalledWith("December 2026");
    await swipeMonth(200);
    expect(screen.getByRole("header", { name: "November 2026" })).toBeOnTheScreen();
    await swipeMonth(-200);
    await swipeMonth(-200);
    expect(screen.getByRole("header", { name: "January" })).toBeOnTheScreen();
    // Too short a slide, and one past this month, both change nothing.
    await swipeMonth(20);
    await swipeMonth(-200);
    expect(screen.getByRole("header", { name: "January" })).toBeOnTheScreen();
    jest.useRealTimers();
  });

  it("has no month for places to try, because they have no day", async () => {
    await open("/");
    expect(await screen.findByRole("button", { name: "Month" })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("tab", { name: "Want to try" }));
    expect(screen.queryByRole("button", { name: "Month" })).toBeNull();
    expect(screen.getByRole("button", { name: "Map" })).toBeOnTheScreen();
  });
});

describe("the kind of a saved place", () => {
  const cafe = { name: "Test Café", kind: "Coffee" as const };
  const kinds = () => db.getAllSync<{ kind: string }>("SELECT kind FROM places");
  const pick = async (from: string, to: string) => {
    await press(`Kind of place, ${from}`);
    await press(to);
  };

  it("changes on its own page at once, for a place to try as well", async () => {
    saveVisit({ place: cafe, score: 7 });
    db.runSync("DELETE FROM unsent");
    const { id } = db.getAllSync<{ id: string }>("SELECT id FROM places")[0]!;
    await open(`/place/${id}`);
    await pick("Coffee", "Bakery");
    expect(await screen.findByRole("button", { name: "Kind of place, Bakery" })).toBeOnTheScreen();
    expect(kinds()).toEqual([{ kind: "Bakery" }]);
    // So that the account hears of it.
    expect(db.getAllSync("SELECT kind FROM unsent")).toEqual([{ kind: "visit" }]);
  });

  it("changes with the visit being edited, and not before it is saved", async () => {
    saveVisit({ place: cafe, score: 7 });
    const { id } = db.getAllSync<{ id: string }>("SELECT id FROM visits")[0]!;
    await open(`/visit/${id}`);
    await pick("Coffee", "Restaurant");
    expect(kinds()).toEqual([{ kind: "Coffee" }]);
    await press("Save changes");
    expect(kinds()).toEqual([{ kind: "Restaurant" }]);
  });

  it("changes with another visit to it", async () => {
    saveVisit({ place: cafe, score: 7 });
    const { id } = db.getAllSync<{ id: string }>("SELECT id FROM places")[0]!;
    await open(`/log?placeId=${id}`);
    await pick("Coffee", "Takeaway");
    await press("9");
    expect(kinds()).toEqual([{ kind: "Coffee" }]);
    await press("Save visit");
    expect(kinds()).toEqual([{ kind: "Takeaway" }]);
    expect(db.getAllSync("SELECT id FROM visits")).toHaveLength(2);
  });
});
