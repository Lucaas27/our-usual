import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { Directory, File, Paths } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import { renderRouter } from "expo-router/testing-library";
import { Alert, Linking } from "react-native";
import { db } from "../src/db";
import { clearLeftoverPhotos, clearOriginals, photoUri } from "../src/photos";
import { deleteVisit, reloadPlaces, saveVisit } from "../src/places";
import { readRecords } from "../src/records";

const open = (initialUrl: string) => renderRouter("./src/app", { initialUrl });
const press = async (name: string) => fireEvent.press(await screen.findByRole("button", { name }));
/** Closes a form that has something in it, and says yes to losing that. */
async function throwAway() {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  await press("Close");
  const buttons = alert.mock.lastCall?.[2];
  await act(async () => buttons?.find(({ text }) => text === "Discard")?.onPress?.());
}
const image = (name: string | RegExp) => screen.queryAllByRole("image", { name });
/** The small pictures in the form. */
const added = () => screen.queryAllByRole("imagebutton", { name: /^Photo/ });

const filesIn = (folder: Directory) =>
  folder.exists ? (folder.list() as File[]).map((file) => file.textSync()).sort() : [];
const savedFiles = () => filesIn(new Directory(Paths.document, "photos"));
const temporaryFiles = () => [
  ...filesIn(new Directory(Paths.cache, "ImagePicker")),
  ...filesIn(new Directory(Paths.cache, "ImageManipulator")),
];

/** What the phone hands over: full-size copies in the app's temporary folder. */
const picked = (...texts: string[]) => ({
  canceled: false as const,
  assets: texts.map((text) => {
    const file = new File(Paths.cache, "ImagePicker", `${text}.heic`);
    void file.write(text);
    return { uri: file.uri, width: 4000, height: 3000 };
  }),
});
const library = jest.mocked(ImagePicker.launchImageLibraryAsync);
const camera = jest.mocked(ImagePicker.launchCameraAsync);
const askForCamera = jest.mocked(ImagePicker.requestCameraPermissionsAsync);
const cameraAnswer = (granted: boolean) =>
  askForCamera.mockResolvedValue({ granted } as ImagePicker.CameraPermissionResponse);

async function addFrom(choice: "Take a photo" | "Choose from library") {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  await press("Add photos");
  const buttons = alert.mock.lastCall?.[2];
  await act(async () => buttons?.find(({ text }) => text === choice)?.onPress?.());
}

const logAt = async (name: string) => {
  saveVisit({ place: { name, kind: "Coffee" }, score: 6, visitedOn: "2026-01-02" });
  await open("/");
  await fireEvent.press((await screen.findAllByText(name))[0]!);
  await press("Log a visit");
};

beforeEach(() => {
  db.execSync("DELETE FROM visits; DELETE FROM wants; DELETE FROM places;");
  clearLeftoverPhotos();
  reloadPlaces();
  jest.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  jest.restoreAllMocks();
  for (const mock of [library, camera, askForCamera]) mock.mockReset();
});

it("saves the photos you add, without the one you remove, and shows them on the place's page", async () => {
  await logAt("Test Café");
  library.mockResolvedValue(picked("one", "two", "three"));
  await addFrom("Choose from library");
  await waitFor(() => expect(added()).toHaveLength(3));
  await fireEvent.press(added()[1]!);
  await press("Remove photo 2");
  expect(added()).toHaveLength(2);
  await press("9");
  await press("Save visit");

  await waitFor(() => expect(screen.queryByLabelText("Note for future me")).toBeNull());
  expect(image("Photo 1 of 2")).toHaveLength(1);
  expect(screen.getByText("1 of 2", { includeHiddenElements: true })).toBeOnTheScreen();
  expect(image(/from this visit/)).toHaveLength(2);
  expect(savedFiles()).toEqual(["small one", "small three"]);
  expect(temporaryFiles()).toEqual([]);
});

it("adds and removes photos of a saved visit, and deletes one only when you save", async () => {
  saveVisit({
    place: { name: "Test Café", kind: "Coffee" },
    score: 6,
    photos: picked("one", "two").assets.map(({ uri }) => uri),
  });
  await open("/");
  await fireEvent.press((await screen.findAllByText("Test Café"))[0]!);
  await press("Edit visit, Today");
  await press("Remove photo 1");
  await throwAway();
  expect(savedFiles()).toEqual(["one", "two"]);

  await press("Edit visit, Today");
  await press("Remove photo 1");
  library.mockResolvedValue(picked("three"));
  await addFrom("Choose from library");
  await waitFor(() => expect(added()).toHaveLength(2));
  await press("Save changes");
  await waitFor(() => expect(savedFiles()).toEqual(["small three", "two"]));
  expect(db.getAllSync("SELECT position FROM photos ORDER BY position")).toEqual([
    { position: 0 },
    { position: 1 },
  ]);
  expect(temporaryFiles()).toEqual([]);
});

it("stops at 6 photos", async () => {
  await logAt("Test Café");
  library.mockResolvedValueOnce(picked("1", "2", "3", "4"));
  await addFrom("Choose from library");
  library.mockResolvedValueOnce(picked("5", "6", "7"));
  await addFrom("Choose from library");
  expect(library).toHaveBeenLastCalledWith(expect.objectContaining({ selectionLimit: 2 }));
  await waitFor(() => expect(added()).toHaveLength(6));
  expect(screen.queryByRole("button", { name: "Add photos" })).toBeNull();
  expect(temporaryFiles()).toHaveLength(6);
});

it("leaves no files when you close without saving", async () => {
  await logAt("Test Café");
  library.mockResolvedValue(picked("one"));
  await addFrom("Choose from library");
  await waitFor(() => expect(added()).toHaveLength(1));
  await throwAway();
  await waitFor(() => expect(temporaryFiles()).toEqual([]));
  expect(savedFiles()).toEqual([]);
});

it("leaves no files when photos arrive after you've closed the screen", async () => {
  await logAt("Test Café");
  let arrive: (photos: ReturnType<typeof picked>) => void = () => undefined;
  library.mockReturnValue(new Promise((resolve) => (arrive = resolve)));
  await addFrom("Choose from library");
  await throwAway();
  await act(async () => arrive(picked("late")));
  await waitFor(() => expect(temporaryFiles()).toEqual([]));
});

it("keeps neither the visit nor its photos when saving fails, and lets you try again", async () => {
  await logAt("Test Café");
  library.mockResolvedValue(picked("one"));
  await addFrom("Choose from library");
  await waitFor(() => expect(added()).toHaveLength(1));
  await press("8");
  const run = db.runSync.bind(db);
  const refuse = jest.spyOn(db, "runSync").mockImplementation(((sql: string, values: []) => {
    if (sql.includes("INTO photos")) throw new Error("disk full");
    return run(sql, values);
  }) as typeof db.runSync);
  await press("Save visit");
  expect(screen.getByText(/That didn’t save/)).toBeOnTheScreen();
  expect(savedFiles()).toEqual([]);
  expect(db.getAllSync("SELECT * FROM visits")).toHaveLength(1);

  refuse.mockRestore();
  await press("Save visit");
  await waitFor(() => expect(savedFiles()).toEqual(["small one"]));
  expect(db.getAllSync("SELECT * FROM visits")).toHaveLength(2);
});

it("saves one visit and keeps its photos when you tap save twice", async () => {
  await logAt("Test Café");
  library.mockResolvedValue(picked("one"));
  await addFrom("Choose from library");
  await waitFor(() => expect(added()).toHaveLength(1));
  await press("8");
  // Both taps land before the screen has closed.
  const save = await screen.findByRole("button", { name: "Save visit" });
  await act(async () => {
    void fireEvent.press(save);
    void fireEvent.press(save);
  });
  await waitFor(() => expect(savedFiles()).toEqual(["small one"]));
  expect(db.getAllSync("SELECT * FROM visits")).toHaveLength(2);
});

it("never deletes a saved photo when copying onto it fails", () => {
  const [photo] = picked("one").assets;
  const visit = { place: { name: "Test Café", kind: "Coffee" as const }, score: 6 };
  saveVisit({ ...visit, photos: [photo!.uri] });
  jest.spyOn(File.prototype, "copySync").mockImplementation(() => {
    throw new Error("already exists");
  });
  expect(() => saveVisit({ ...visit, photos: [photo!.uri] })).toThrow("already exists");
  expect(savedFiles()).toEqual(["one"]);
});

it("deletes a visit's own photos with it, and no others", () => {
  const place = { name: "Test Café", kind: "Coffee" as const };
  const [one, two] = picked("one", "two").assets;
  saveVisit({ place, score: 6, photos: [one!.uri] });
  saveVisit({ place, score: 9, photos: [two!.uri] });
  const [visit] = db.getAllSync<{ id: string }>("SELECT id FROM visits WHERE score = 6");
  deleteVisit(visit!.id);
  expect(savedFiles()).toEqual(["two"]);
  expect(db.getAllSync("SELECT * FROM photos")).toHaveLength(1);
});

it("saves nothing when a photo's file has gone", () => {
  expect(() =>
    saveVisit({
      place: { name: "Test Café", kind: "Coffee" },
      score: 6,
      photos: [new File(Paths.cache, "gone.jpg").uri],
    }),
  ).toThrow("ENOENT");
  expect(db.getAllSync("SELECT * FROM places")).toEqual([]);
});

it("explains when the camera isn't allowed, and opens Settings", async () => {
  const settings = jest.spyOn(Linking, "openSettings").mockResolvedValue();
  await logAt("Test Café");
  cameraAnswer(false);
  await addFrom("Take a photo");
  expect(screen.getByText(/isn’t allowed to use the camera/)).toBeOnTheScreen();
  expect(camera).not.toHaveBeenCalled();
  await press("Open Settings");
  expect(settings).toHaveBeenCalled();

  cameraAnswer(true);
  camera.mockResolvedValue(picked("snap"));
  await addFrom("Take a photo");
  await waitFor(() => expect(added()).toHaveLength(1));
  expect(screen.queryByText(/isn’t allowed to use the camera/)).toBeNull();
});

it("keeps the good photos when one can't be read", async () => {
  await logAt("Test Café");
  library.mockResolvedValue(picked("broken", "good"));
  await addFrom("Choose from library");
  await waitFor(() => expect(added()).toHaveLength(1));
  expect(screen.getByText(/Some photos couldn’t be added/)).toBeOnTheScreen();
  expect(temporaryFiles()).toEqual(["small good"]);
});

it("keeps no originals when the phone gives up on the whole choice", async () => {
  await logAt("Test Café");
  library.mockResolvedValueOnce(picked("good"));
  await addFrom("Choose from library");
  await waitFor(() => expect(added()).toHaveLength(1));
  library.mockImplementationOnce(async () => {
    picked("copied", "before");
    throw new Error("the third is only in iCloud");
  });
  await addFrom("Choose from library");
  expect(await screen.findByText(/Some photos couldn’t be added/)).toBeOnTheScreen();
  expect(added()).toHaveLength(1);
  expect(temporaryFiles()).toEqual(["small good"]);
});

it("pictures a place with the first photo from its highest-scored visit that has one", async () => {
  const visit = (score: number, ...photos: string[]) =>
    saveVisit({
      place: { name: "Test Café", kind: "Coffee" },
      score,
      photos: picked(...photos).assets.map(({ uri }) => uri),
    });
  visit(10);
  visit(8, "best", "second");
  visit(5, "worse");
  await open("/");
  await fireEvent.press(await screen.findByRole("button", { name: "Rating" }));
  expect(await screen.findAllByText("Test Café")).toHaveLength(2);
  const pictures = screen.root!.queryAll(({ type }) => type === "Image", {
    includeSelf: false,
  });
  // At the top of the screen, and in its row.
  const saved = readRecords().visits.find(({ score }) => score === 8)!;
  const best = { uri: photoUri(saved.photos[0]!) };
  expect(pictures.map(({ props }) => props.source)).toEqual([best, best]);
});

it("doesn't open each saved photo to see that it is still needed", () => {
  const photos = Array.from({ length: 5 }, (_, index) => picked(`${index}`).assets[0]!.uri);
  saveVisit({ place: { name: "Test Café", kind: "Coffee" }, score: 6, photos });
  // What a file and a folder have in common. On a phone, each look at it leaves the app's own code.
  const nameOf = jest.spyOn(Object.getPrototypeOf(File.prototype), "name", "get");
  clearLeftoverPhotos();
  expect(nameOf).not.toHaveBeenCalled();
  nameOf.mockRestore();
  expect(savedFiles()).toHaveLength(5);
});

it("clears files left by a visit that was never saved, and keeps the saved ones", () => {
  saveVisit({
    place: { name: "Test Café", kind: "Coffee" },
    score: 6,
    photos: [picked("saved").assets[0]!.uri],
  });
  void new File(Paths.document, "photos", "orphan.jpg").write("orphan");
  void new File(Paths.document, "photos", "folder", "inside.jpg").write("orphan");
  clearLeftoverPhotos();
  expect(savedFiles()).toEqual(["saved"]);
  expect(temporaryFiles()).toEqual([]);
});

it("clears the original that iOS keeps of a photo you crop, and nothing else of its own", () => {
  const temporary = new Directory(Paths.cache, "..", "..", "tmp");
  const original = new File(temporary, "7F6A0D11-BC46-441B-A304-72445CDD1301.jpeg");
  for (const clear of [clearOriginals, clearLeftoverPhotos]) {
    void original.write("with its location");
    void new File(temporary, "CFNetworkDownload_a1.tmp").write("a download");
    void new File(temporary, "TemporaryItems", "one").write("inside");
    clear();
    expect((temporary.list() as File[]).map(({ name }) => name).sort()).toEqual([
      "CFNetworkDownload_a1.tmp",
      "TemporaryItems",
    ]);
  }
});
