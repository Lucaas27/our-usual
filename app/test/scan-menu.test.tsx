import { act, fireEvent, screen } from "@testing-library/react-native";
import { Directory, File, Paths } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import { renderRouter } from "expo-router/testing-library";
import { Alert, Linking } from "react-native";
import { db } from "../src/db";
import { reloadPlaces, saveVisit } from "../src/places";
import { readRecords } from "../src/records";
import { slopFor } from "../src/ui/menu-scanner";

const mockRead = jest.fn();
jest.mock("expo", () => {
  const expo = jest.requireActual("expo");
  return {
    ...expo,
    requireNativeModule: (name: string) =>
      name === "MenuReader" ? { readAsync: mockRead } : expo.requireNativeModule(name),
  };
});

const press = async (name: string | RegExp) =>
  fireEvent.press(await screen.findByRole("button", { name }));
const leftovers = () =>
  ["ImagePicker", "ImageManipulator"].flatMap((name) => {
    const folder = new Directory(Paths.cache, name);
    return folder.exists ? folder.list() : [];
  });
const library = jest.mocked(ImagePicker.launchImageLibraryAsync);
const line = (text: string, left: number, top: number) => ({
  text,
  left,
  top,
  width: text.length * 15,
  height: 30,
});
const menu = {
  width: 1000,
  height: 1500,
  lines: [
    line("Miso ramen", 50, 100),
    line("13.5", 800, 100),
    line("Gyoza", 50, 200),
    line("£6", 800, 200),
    line("Soup of the day", 50, 300),
  ],
};

async function scan(choice = "Choose a photo") {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  await press("Scan the menu");
  const buttons = alert.mock.lastCall?.[2];
  await act(async () => buttons?.find(({ text }) => text === choice)?.onPress?.());
}
const layOut = async () =>
  fireEvent(await screen.findByTestId("menu"), "layout", {
    nativeEvent: { layout: { x: 0, y: 0, width: 400, height: 600 } },
  });

beforeEach(async () => {
  db.execSync("DELETE FROM visits; DELETE FROM wants; DELETE FROM places;");
  reloadPlaces();
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  mockRead.mockReset().mockResolvedValue(menu);
  library.mockImplementation(async () => {
    const file = new File(Paths.cache, "ImagePicker", "menu.heic");
    await file.write("menu");
    return { canceled: false, assets: [{ uri: file.uri, width: 3000, height: 4000 }] } as never;
  });
  saveVisit({
    place: { name: "Test Noodle Bar", kind: "Restaurant" },
    score: 6,
    visitedOn: "2026-01-02",
  });
  const { id } = readRecords().places[0]!;
  await renderRouter("./src/app", { initialUrl: `/log?placeId=${id}` });
});
afterEach(() => jest.restoreAllMocks());

it("adds the dishes tapped on a photo of the menu, and what they cost", async () => {
  await press("Add a dish");
  await scan();
  await layOut();
  expect(screen.getByRole("button", { name: "Add dishes" })).toBeDisabled();
  await press("Miso ramen, £13.50");
  expect(screen.getByText("Total £13.50")).toBeOnTheScreen();
  await press("Soup of the day");
  // It wouldn't be the whole price.
  expect(screen.queryByText(/^Total/)).toBeNull();
  await press("Soup of the day");
  await press("Gyoza, £6.00");
  expect(screen.getByText("Total £19.50")).toBeOnTheScreen();
  await press("Add 2 dishes");
  // Several at once are never asked about one by one.
  expect(screen.queryByText("How was it?")).toBeNull();
  expect(screen.getByText("Tap a dish to rate it")).toBeOnTheScreen();
  expect(screen.queryByText("What did you have?")).toBeNull();
  expect(screen.getByLabelText("Price").props.value).toBe("£19.50");
  expect(leftovers()).toEqual([]);
  await press("8");
  await press("Save visit");
  expect(readRecords().visits).toContainEqual(
    expect.objectContaining({ dishes: ["Miso ramen", "Gyoza"], pricePence: 1950, photos: [] }),
  );
});

it("leaves a price alone that is already there", async () => {
  await fireEvent.changeText(screen.getByLabelText("Price"), "40");
  await press("Add a dish");
  await scan();
  await layOut();
  await press("Gyoza, £6.00");
  await press("Add 1 dish");
  expect(screen.getByLabelText("Price").props.value).toBe("40");
});

it("deletes the photo when the menu is closed, and when it can't be read", async () => {
  await press("Add a dish");
  await scan();
  await layOut();
  expect(leftovers()).toHaveLength(1);
  await fireEvent.press(screen.getAllByRole("button", { name: "Close" }).at(-1)!);
  expect(leftovers()).toEqual([]);

  mockRead.mockResolvedValueOnce({ ...menu, lines: [] });
  await scan();
  expect(screen.getByText(/^No words found/)).toBeOnTheScreen();
  mockRead.mockRejectedValueOnce(new Error("unreadable"));
  await scan();
  expect(screen.getByText(/^That didn’t work/)).toBeOnTheScreen();
  expect(leftovers()).toEqual([]);
});

it("says so when the camera is off", async () => {
  jest
    .mocked(ImagePicker.requestCameraPermissionsAsync)
    .mockResolvedValue({ granted: false } as never);
  const settings = jest.spyOn(Linking, "openSettings").mockResolvedValue();
  await press("Add a dish");
  await scan("Take a photo");
  expect(screen.getByText(/can’t use the camera/)).toBeOnTheScreen();
  await press("Open Settings");
  expect(settings).toHaveBeenCalled();
});

it("gives each dish as much room for a finger as the lines beside it leave", () => {
  const dish = (top: number, left = 50) => ({
    name: "Tea",
    box: { left, top, width: 300, height: 30 },
  });
  // Alone, or beside another column, it gets 44 points in all.
  const alone = [dish(100), dish(100, 600)];
  expect(slopFor(alone[0]!, alone, 0.4)).toBe(12);
  // Two lines that are close share the space between them.
  const close = [dish(100), dish(160)];
  const [first, second] = close.map((one) => slopFor(one, close, 0.4));
  expect(first! + second!).toBeCloseTo(30 * 0.4 - 8);
});
