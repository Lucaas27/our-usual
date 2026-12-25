import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { Directory, File, Paths } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import { renderRouter } from "expo-router/testing-library";
import { Alert, AppState } from "react-native";
import { db } from "../src/db";
import * as Dishes from "../src/dishes";
import { forgetDraft, readDraft } from "../src/draft";
import { clearLeftoverPhotos } from "../src/photos";
import { reloadPlaces, saveVisit, today } from "../src/places";
import { readRecords } from "../src/records";
import { signOutAndClear } from "../src/sync";

const open = (initialUrl: string) => renderRouter("./src/app", { initialUrl });
const press = async (name: string) => fireEvent.press(await screen.findByRole("button", { name }));
const note = () => screen.getByLabelText("Note for future me");
const write = (words: string) => fireEvent.changeText(note(), words);
const drafts = () => {
  const folder = new Directory(Paths.cache, "ImageManipulator");
  return folder.exists ? (folder.list() as File[]).map((file) => file.textSync()) : [];
};

let alert: jest.SpyInstance<void, Parameters<typeof Alert.alert>>;
const question = () => alert.mock.lastCall?.[0];
async function answer(text: string) {
  const [title, , buttons] = alert.mock.lastCall!;
  const button = buttons?.find((one) => one.text === text);
  if (!button) throw new Error(`${title} has no ${text}`);
  alert.mockClear();
  await act(async () => button.onPress?.());
}

let listen: jest.SpyInstance;
/** What iOS tells the app just before it may end it. */
const leaveApp = () =>
  act(async () => {
    for (const [, hear] of listen.mock.calls) hear("background");
  });
/** Ends the app without closing anything, then opens it again. */
async function restart() {
  await leaveApp();
  await screen.unmount();
  listen.mockClear();
  alert.mockClear();
  await open("/");
}

const cafe = { name: "Test Café", kind: "Coffee" as const };
async function logAtCafe() {
  saveVisit({ place: cafe, score: 6, visitedOn: "2026-01-02" });
  const [place] = readRecords().places;
  await open(`/place/${place!.id}`);
  await press("Log a visit");
}
async function addPhoto(text: string) {
  const original = new File(Paths.cache, "ImagePicker", `${text}.heic`);
  void original.write(text);
  jest.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValue({
    canceled: false,
    assets: [{ uri: original.uri, width: 4000, height: 3000 }],
  });
  await press("Add photos");
  await answer("Choose from library");
  await waitFor(() => expect(screen.getAllByLabelText(/^Photo \d$/)).toHaveLength(1));
}

beforeEach(() => {
  db.execSync("DELETE FROM visits; DELETE FROM wants; DELETE FROM places;");
  forgetDraft();
  clearLeftoverPhotos();
  reloadPlaces();
  alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  listen = jest.spyOn(AppState, "addEventListener");
});
afterEach(() => {
  jest.restoreAllMocks();
});

describe("closing a form", () => {
  it("asks first when something is written, and keeps it if you carry on", async () => {
    await logAtCafe();
    await write("Window seat");
    await press("Close");
    expect(question()).toBe("Throw this visit away?");
    await answer("Keep editing");
    expect(note()).toHaveProp("value", "Window seat");

    await press("Close");
    await answer("Throw away");
    expect(screen.queryByLabelText("Note for future me")).toBeNull();
    expect(readRecords().visits).toHaveLength(1);
  });

  it("doesn't ask when there is nothing to lose, or once it is saved", async () => {
    await logAtCafe();
    await press("Close");
    expect(screen.queryByLabelText("Note for future me")).toBeNull();
    await press("Log a visit");
    await write("Window seat");
    await press("8");
    await press("Save visit");
    expect(screen.queryByLabelText("Note for future me")).toBeNull();
    expect(readRecords().visits).toHaveLength(2);
    expect(alert).not.toHaveBeenCalled();
  });

  it("can't be pulled down while there is something to lose, and asks instead", async () => {
    await logAtCafe();
    const card = () =>
      screen.root!.queryAll(({ props }) => props.preventNativeDismiss === true, {
        includeSelf: false,
      });
    expect(card()).toHaveLength(0);
    await write("Window seat");
    expect(card()).toHaveLength(1);
    // What the phone tells the app when someone tries.
    await act(async () =>
      card()[0]!.props.onNativeDismissCancelled({ nativeEvent: { dismissCount: 1 } }),
    );
    expect(question()).toBe("Throw this visit away?");
    expect(note()).toHaveProp("value", "Window seat");
  });

  it("asks before losing changes to a visit, and not when deleting it", async () => {
    saveVisit({ place: cafe, score: 6, note: "Old" });
    const [visit] = readRecords().visits;
    await open(`/visit/${visit!.id}`);
    await write("New");
    await press("Close");
    expect(question()).toBe("Throw your changes away?");
    await answer("Keep editing");
    // Put back as it was, there is nothing to lose.
    await write("Old");
    await press("Close");
    expect(alert).not.toHaveBeenCalled();

    await screen.unmount();
    await open(`/visit/${visit!.id}`);
    await write("New");
    await press("Delete visit");
    await answer("Delete");
    expect(alert).not.toHaveBeenCalled();
    expect(readRecords().visits).toEqual([]);
  });

  it("asks before losing a place to try", async () => {
    await open("/want");
    await fireEvent.changeText(screen.getByLabelText("Note"), "Priya says so");
    await press("Close");
    expect(question()).toBe("Throw this away?");
    await answer("Throw away");
    expect(screen).toHavePathname("/");
  });
});

describe("a visit being written when the app ends", () => {
  it("is offered at the next start, with everything in it", async () => {
    await logAtCafe();
    await write("Window seat");
    await press("8");
    await addPhoto("one");
    await restart();
    expect(alert.mock.lastCall?.slice(0, 2)).toEqual([
      "Carry on with your visit?",
      "You were writing about Test Café when TasteDiary closed.",
    ]);
    expect(drafts()).toEqual(["small one"]);
    await answer("Carry on");
    expect(note()).toHaveProp("value", "Window seat");
    expect(screen.getAllByLabelText(/^Photo \d$/)).toHaveLength(1);

    await press("Save visit");
    const saved = readRecords().visits.find(({ score }) => score === 8);
    expect(saved).toMatchObject({ note: "Window seat", visitedOn: today() });
    expect(saved!.photos).toHaveLength(1);
    expect(readDraft()).toBeUndefined();
    await restart();
    expect(alert).not.toHaveBeenCalled();
    expect(drafts()).toEqual([]);
  });

  it("keeps the day it was written on", async () => {
    await logAtCafe();
    await write("Late one");
    await leaveApp();
    expect(readDraft()?.visit.visitedOn).toBe(today());
    const { visit, ...rest } = readDraft()!;
    const yesterday = today(new Date(Date.now() - 24 * 60 * 60 * 1000));
    db.runSync("UPDATE settings SET value = ? WHERE name = 'draft'", [
      JSON.stringify({ ...rest, visit: { ...visit, visitedOn: yesterday } }),
    ]);
    await screen.unmount();
    await open("/");
    await answer("Carry on");
    await press("8");
    await press("Save visit");
    expect(readRecords().visits.map(({ visitedOn }) => visitedOn)).toContain(yesterday);
  });

  it("leaves nothing behind once it is thrown away, at the start or in the form", async () => {
    await logAtCafe();
    await addPhoto("one");
    await restart();
    await answer("Throw away");
    expect(drafts()).toEqual([]);
    expect(readDraft()).toBeUndefined();

    await screen.unmount();
    await logAtCafe();
    await addPhoto("two");
    await leaveApp();
    expect(readDraft()?.visit.photos).toHaveLength(1);
    await press("Close");
    await answer("Throw away");
    expect(drafts()).toEqual([]);
    await restart();
    expect(alert).not.toHaveBeenCalled();
  });

  it("comes back when the form itself breaks and is tried again", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    await logAtCafe();
    await addPhoto("one");
    await write("Window seat");
    await leaveApp();
    const broken = jest.spyOn(Dishes, "useDishIdeas").mockImplementation(() => {
      throw new Error("a made-up mistake");
    });
    await write("Window seat!");
    expect(screen.getByRole("header", { name: "Something went wrong" })).toBeOnTheScreen();
    broken.mockRestore();
    await press("Try again");
    expect(note()).toHaveProp("value", "Window seat");
    expect(drafts()).toEqual(["small one"]);
    expect(screen.getAllByLabelText(/^Photo \d$/)).toHaveLength(1);
  });

  it("isn't opened by a visit to somewhere else", async () => {
    await logAtCafe();
    await write("Window seat");
    await leaveApp();
    await screen.unmount();
    await open("/log");
    expect(screen.getByText("Where did you go?")).toBeOnTheScreen();
  });

  it("goes with the diary when someone signs out", async () => {
    await logAtCafe();
    await addPhoto("one");
    await leaveApp();
    await screen.unmount();
    await signOutAndClear();
    expect(readDraft()).toBeUndefined();
    expect(drafts()).toEqual([]);
  });

  it("is forgotten when it can't be read", async () => {
    db.runSync("INSERT OR REPLACE INTO settings (name, value) VALUES ('draft', '{\"layout\":1}')");
    await open("/");
    expect(alert).not.toHaveBeenCalled();
  });
});
