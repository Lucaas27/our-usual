import { File, Paths } from "expo-file-system";
import { strToU8, unzipSync, zipSync } from "fflate";
import { fireEvent, screen } from "@testing-library/react-native";
import { renderRouter } from "expo-router/testing-library";
import { Share } from "react-native";
import { restoreCopy, saveCopy } from "../src/backup";
import { db } from "../src/db";
import { clearLeftoverPhotos, photoUri } from "../src/photos";
import { changeVisit, deleteVisit, reloadPlaces, saveVisit, saveWant } from "../src/places";

const jpeg = (text: string) => new Uint8Array([0xff, 0xd8, ...strToU8(text)]);
const photo = (text: string) => {
  const file = new File(Paths.cache, `${text}.jpg`);
  void file.write(jpeg(text));
  return file.uri;
};
const cafe = {
  name: "Test Café",
  kind: "Coffee" as const,
  overtureId: "made-up-1",
  address: "1 Example St",
  position: { longitude: -2.24, latitude: 53.48 },
};
const erase = () => {
  db.execSync("DELETE FROM visits; DELETE FROM wants; DELETE FROM places; DELETE FROM last_copy;");
  clearLeftoverPhotos();
  reloadPlaces();
};
const count = (table: string) => db.getAllSync(`SELECT * FROM ${table}`).length;
const visitId = () => db.getAllSync<{ id: string }>("SELECT id FROM visits")[0]!.id;
const everything = () =>
  Object.fromEntries(
    ["places", "visits", "wants", "dishes", "companions"].map((table) => [
      table,
      // When something last changed is between this phone and an account, so it isn't in a copy.
      db
        .getAllSync<object>(`SELECT * FROM ${table} ORDER BY 1, 2`)
        .map((row) => ({ ...row, changed_at: undefined })),
    ]),
  );

/** Saves a copy, keeping what the share sheet was given. */
async function save(action: "sharedAction" | "dismissedAction" = "sharedAction") {
  let bytes = new Uint8Array();
  const share = jest.spyOn(Share, "share").mockImplementation(async (content) => {
    bytes = await new File((content as { url: string }).url).bytes();
    return { action, activityType: null } as never;
  });
  const saved = await saveCopy();
  const { url } = share.mock.lastCall![0] as { url: string };
  expect(new File(url).exists).toBe(true);
  clearLeftoverPhotos();
  expect(new File(url).exists).toBe(false);
  return { saved, bytes, name: decodeURIComponent(url.split("/").at(-1)!) };
}
const restore = (bytes: Uint8Array) => {
  const file = new File(Paths.cache, "picked.zip");
  void file.write(bytes);
  jest.mocked(File.pickFileAsync).mockResolvedValue({ result: file, canceled: false } as never);
  return restoreCopy();
};
/** A copy with its list changed, as a damaged or made-up one could be. */
const changed = (bytes: Uint8Array, change: (copy: any) => void) => {
  const files = unzipSync(bytes);
  const copy = JSON.parse(new TextDecoder().decode(files["tastediary.json"]));
  change(copy);
  return zipSync({ ...files, "tastediary.json": strToU8(JSON.stringify(copy)) });
};

beforeEach(erase);
afterEach(() => jest.restoreAllMocks());

const logSome = () => {
  saveVisit({
    place: cafe,
    score: 9.2,
    visitedOn: "2026-01-02",
    wouldGoBack: false,
    dishes: ["Flat white", "Café ☕ crème"],
    people: ["Alex", "Priya"],
    pricePence: 780,
    note: "Window seat\nGo early",
    photos: [photo("one"), photo("two")],
  });
  saveVisit({ place: { name: "Test Shed", kind: "Bakery" }, score: 4, visitedOn: "2026-01-03" });
  saveWant({ name: "Test Pub", kind: "Pub or bar", note: "Pies" });
};

it("brings everything back on an empty phone, exactly as it was", async () => {
  logSome();
  const { saved, bytes, name } = await save();
  expect(saved).toBe(true);
  expect(name).toMatch(/^TasteDiary \d{4}-\d\d-\d\d\.zip$/);
  const before = everything();
  erase();
  expect(await restore(bytes)).toEqual({ visits: 2, wants: 1, moved: 0, lostPhotos: 0 });
  expect(everything()).toEqual(before);
  const photos = db.getAllSync<{ file: string }>("SELECT file FROM photos ORDER BY position");
  expect(await Promise.all(photos.map(({ file }) => new File(photoUri(file)).bytes()))).toEqual([
    jpeg("one"),
    jpeg("two"),
  ]);
});

it("reads a copy that a computer has compressed", async () => {
  logSome();
  const { bytes } = await save();
  erase();
  expect(await restore(changed(bytes, () => undefined))).toMatchObject({
    visits: 2,
    lostPhotos: 0,
  });
});

it("adds only what's missing, and changes nothing that's here", async () => {
  logSome();
  const { bytes } = await save();
  expect(await restore(bytes)).toEqual({ visits: 0, wants: 0, moved: 0, lostPhotos: 0 });
  const id = db.getAllSync<{ id: string }>("SELECT id FROM visits WHERE score = 4")[0]!.id;
  changeVisit(id, { score: 5, visitedOn: "2026-01-03", removedPhotos: [], newPhotos: [] });
  deleteVisit(db.getAllSync<{ id: string }>("SELECT id FROM visits WHERE score > 9")[0]!.id);
  expect(await restore(bytes)).toEqual({ visits: 1, wants: 0, moved: 0, lostPhotos: 0 });
  expect(db.getAllSync("SELECT score FROM visits ORDER BY score")).toEqual([
    { score: 5 },
    { score: 9.2 },
  ]);
  expect(count("photos")).toBe(2);
});

it("joins a place that was added again on the new phone, in only one tab", async () => {
  logSome();
  const { bytes } = await save();
  erase();
  saveWant(cafe);
  saveVisit({ place: { name: "test pub", kind: "Pub or bar" }, score: 8 });
  expect(await restore(bytes)).toEqual({ visits: 2, wants: 0, moved: 1, lostPhotos: 0 });
  expect(count("places")).toBe(3);
  expect(count("wants")).toBe(0);
});

it("knows which visits a lost phone would lose", async () => {
  const waiting = () => db.getAllSync("SELECT id FROM visits WHERE in_copy = 0").length;
  logSome();
  expect((await save("dismissedAction")).saved).toBe(false);
  expect(waiting()).toBe(2);
  const { bytes } = await save();
  expect(waiting()).toBe(0);
  changeVisit(visitId(), { score: 3, removedPhotos: [], newPhotos: [] });
  saveVisit({ place: cafe, score: 7 });
  expect(waiting()).toBe(2);
  erase();
  await restore(bytes);
  expect(waiting()).toBe(0);
});

it("still saves and restores a visit when one of its photos is gone", async () => {
  logSome();
  const [first] = db.getAllSync<{ file: string }>("SELECT file FROM photos ORDER BY position");
  new File(photoUri(first!.file)).delete();
  const { bytes } = await save();
  erase();
  expect(await restore(bytes)).toEqual({ visits: 2, wants: 1, moved: 0, lostPhotos: 1 });
  expect(count("photos")).toBe(1);
});

it("doesn't call a visit copied when it changed while the copy was being made", async () => {
  logSome();
  jest.spyOn(Share, "share").mockImplementation(async () => {
    changeVisit(visitId(), { score: 3, removedPhotos: [], newPhotos: [] });
    return { action: "sharedAction" } as never;
  });
  await saveCopy();
  expect(db.getAllSync("SELECT id FROM visits WHERE in_copy = 0")).toEqual([{ id: visitId() }]);
});

it("makes one copy when asked twice at once", async () => {
  logSome();
  const share = jest.spyOn(Share, "share").mockResolvedValue({ action: "sharedAction" } as never);
  expect(await Promise.all([saveCopy(), saveCopy()])).toEqual([true, true]);
  expect(share).toHaveBeenCalledTimes(1);
});

it("notices damage inside the list, and inside a photo", async () => {
  logSome();
  const { bytes } = await save();
  erase();
  // One character for each byte, so that nothing but the change differs.
  const text = Array.from(bytes, (byte) => String.fromCharCode(byte)).join("");
  const damage = (from: string, to: string) => {
    expect(text).toContain(from);
    return Uint8Array.from(text.replace(from, to), (character) => character.charCodeAt(0));
  };
  await expect(restore(damage('"score":9.2', '"score":9.3'))).rejects.toMatchObject({
    reason: "unreadable",
  });
  expect(count("visits")).toBe(0);
  expect(await restore(damage("\xff\xd8one", "\xff\xd8onx"))).toMatchObject({
    visits: 2,
    lostPhotos: 1,
  });
});

it("reads a copy whose folder was zipped again on a Mac", async () => {
  logSome();
  const { bytes } = await save();
  erase();
  const files = Object.entries(unzipSync(bytes)).map(([name, file]) => [`My copy/${name}`, file]);
  const again = zipSync({
    "__MACOSX/My copy/._tastediary.json": strToU8("x"),
    ...Object.fromEntries(files),
  });
  expect(await restore(again)).toMatchObject({ visits: 2, lostPhotos: 0 });
});

it.each([
  ["far too many photos", (copy: any) => (copy.visits[0].photos = Array(7).fill("a.jpg"))],
  ["a score that's too high", (copy: any) => (copy.visits[1].score = 11)],
  ["a day that doesn't exist", (copy: any) => (copy.visits[1].visitedOn = "2026-02-31")],
  ["a photo outside the folder", (copy: any) => (copy.visits[0].photos = ["../../a.jpg"])],
  ["a visit to no place", (copy: any) => (copy.visits[1].placeId = "gone")],
  ["a kind we don't have", (copy: any) => (copy.places[0].kind = "Casino")],
  ["another app's list", (copy: any) => (copy.app = "Other")],
])("adds nothing at all from a copy with %s", async (_, change) => {
  logSome();
  const { bytes } = await save();
  erase();
  await expect(restore(changed(bytes, change))).rejects.toMatchObject({ reason: "unreadable" });
  expect(count("places") + count("visits") + count("wants")).toBe(0);
});

it("says so when a copy comes from a newer app, is cut short, or isn't a zip", async () => {
  logSome();
  const { bytes } = await save();
  await expect(restore(changed(bytes, (copy) => (copy.version = 2)))).rejects.toMatchObject({
    reason: "newer",
  });
  for (const broken of [bytes.slice(0, -100), strToU8("hello"), new Uint8Array()]) {
    await expect(restore(broken)).rejects.toMatchObject({ reason: "unreadable" });
  }
});

it("leaves no photos behind when saving to the database fails", async () => {
  logSome();
  const { bytes } = await save();
  erase();
  jest.spyOn(db, "withTransactionSync").mockImplementation(() => {
    throw new Error("disk full");
  });
  const write = jest.spyOn(File.prototype, "write");
  await expect(restore(bytes)).rejects.toThrow("disk full");
  const written = write.mock.contexts.slice(1) as File[];
  expect(written).toHaveLength(2);
  expect(written.filter(({ exists }) => exists)).toEqual([]);
});

describe("the Your data screen", () => {
  const press = async (name: string) =>
    fireEvent.press(await screen.findByRole("button", { name }));
  const open = async () => {
    await renderRouter("./src/app", { initialUrl: "/" });
    await press("Your profile");
    await press("Save or restore a copy");
  };

  it("saves a copy, and says which visits came after it", async () => {
    logSome();
    await open();
    expect(await screen.findByText("You haven’t saved a copy yet")).toBeOnTheScreen();
    expect(screen.getByText("3 places, 2 visits, 2 photos")).toBeOnTheScreen();
    jest.spyOn(Share, "share").mockResolvedValue({ action: "sharedAction" } as never);
    await press("Save a copy");
    expect(await screen.findByText("Copy saved.")).toBeOnTheScreen();
    expect(screen.getByText("Every visit is in a copy")).toBeOnTheScreen();
    await press("Back");
    // Back goes to the profile, which is where this screen is opened from.
    saveVisit({ place: cafe, score: 7 });
    await press("Save or restore a copy");
    expect(await screen.findByText("1 visit isn’t in your last copy")).toBeOnTheScreen();
    expect(screen.getByText(/You last saved one today/)).toBeOnTheScreen();
  });

  it("restores a copy, does nothing if you choose none, and explains a wrong file", async () => {
    logSome();
    const { bytes } = await save();
    erase();
    await open();
    expect(screen.getByRole("button", { name: "Save a copy" })).toBeDisabled();
    const pick = jest.mocked(File.pickFileAsync);
    pick.mockResolvedValue({ result: null, canceled: true } as never);
    await press("Restore from a copy");
    expect(await screen.findByText("Nothing to copy yet")).toBeOnTheScreen();
    expect(screen.queryByRole("alert")).toBeNull();

    jest.spyOn(console, "error").mockImplementation(() => undefined);
    const file = new File(Paths.cache, "picked.zip");
    pick.mockResolvedValue({ result: file, canceled: false } as never);
    void file.write("not a zip");
    await press("Restore from a copy");
    expect(await screen.findByText(/isn’t a TasteDiary copy/)).toBeOnTheScreen();
    void file.write(bytes);
    await press("Restore from a copy");
    expect(await screen.findByText("Added 2 visits and 1 place to try.")).toBeOnTheScreen();
  });
});
