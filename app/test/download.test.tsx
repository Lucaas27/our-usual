import { act, fireEvent, screen } from "@testing-library/react-native";
import * as Apple from "expo-apple-authentication";
import { File, Paths } from "expo-file-system";
import { renderRouter } from "expo-router/testing-library";
import { Alert, Share } from "react-native";
import { signIn } from "../src/account";
import { db } from "../src/db";
import { photosNotHere, shareDiary } from "../src/download";
import { readListContent, refreshListContent, refreshLists } from "../src/lists";
import { fetchPhotos } from "../src/outbox";
import { clearLeftoverPhotos, photoUri } from "../src/photos";
import { reloadPlaces, saveVisit, saveWant } from "../src/places";
import { signOutAndClear } from "../src/sync";

jest.mock("expo-crypto", () => jest.requireActual("node:crypto"));

const photo = (text: string) => {
  const file = new File(Paths.cache, `${text.trim()}.jpg`);
  void file.write(text);
  return file.uri;
};
const cafe = {
  name: "Test Café",
  kind: "Coffee" as const,
  overtureId: "made-up-1",
  address: "1 Example St",
  position: { longitude: -2.24, latitude: 53.48 },
};
const logSome = () => {
  saveVisit({
    place: cafe,
    score: 9.2,
    visitedOn: "2026-01-02",
    dishes: ["Flat white", "Fish & chips"],
    dishRatings: [{ dish: "Fish & chips", rating: "loved" }],
    people: ["Priya", "Mum"],
    pricePence: 780,
    note: "Window seat\n<b>Go early</b>",
    photos: [photo("one"), photo("two")],
  });
  saveVisit({ place: { name: "A/B: Shed", kind: "Bakery" }, score: 4, visitedOn: "2026-01-03" });
  saveWant({ name: "Test Pub", kind: "Pub or bar", note: "Pies", link: pubPage });
};
const pubPage = "https://example.com/pub?a=1&b=2";
const photoNames = () =>
  db.getAllSync<{ file: string }>("SELECT file FROM photos ORDER BY rowid").map(({ file }) => file);

const { crc32 } = jest.requireActual("node:zlib");
const { readdirSync, statSync } = jest.requireActual("node:fs");
const words = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

/** Reads a zip by its list at the end, as a computer does, and checks every file in it. */
function unzip(zip: Uint8Array) {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const four = (at: number) => view.getUint32(at, true);
  const end = zip.length - 22;
  expect(four(end)).toBe(0x06054b50);
  const files = new Map<string, Uint8Array>();
  let at = four(end + 16);
  for (let left = view.getUint16(end + 10, true); left > 0; left -= 1) {
    expect(four(at)).toBe(0x02014b50);
    const [size, start] = [four(at + 24), four(at + 42)];
    const nameLength = view.getUint16(at + 28, true);
    const name = words(zip.slice(at + 46, at + 46 + nameLength));
    expect(four(start)).toBe(0x04034b50);
    const from = start + 30 + nameLength;
    expect(words(zip.slice(start + 30, from))).toBe(name);
    const file = zip.slice(from, from + size);
    expect(crc32(file)).toBe(four(at + 16));
    files.set(name, file);
    at += 46 + nameLength;
  }
  expect(at).toBe(end);
  return files;
}

let shared: { url: string; bytes: Uint8Array } | undefined;
let action: "sharedAction" | "dismissedAction";
beforeEach(() => {
  shared = undefined;
  action = "sharedAction";
  jest.spyOn(Share, "share").mockImplementation(async (content) => {
    const { url } = content as { url: string };
    shared = { url, bytes: await new File(url).bytes() };
    return { action, activityType: null } as never;
  });
  jest
    .spyOn(globalThis, "fetch")
    .mockImplementation(async () => new Response(null, { status: 204 }));
  jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
});
afterEach(async () => {
  jest.useRealTimers();
  // A file that went nowhere is cleared at once, which stops the wait to clear the one before.
  jest.mocked(Share.share).mockResolvedValue({
    action: "dismissedAction",
    activityType: undefined,
  });
  await shareDiary();
  await act(signOutAndClear);
  jest.restoreAllMocks();
});

async function download() {
  await shareDiary();
  const files = unzip(shared!.bytes);
  const text = (name: string) => words(files.get(name)!);
  return { files, page: text("My diary.html"), data: JSON.parse(text("tastediary.json")) };
}

it("makes one file with every visit, place to try and photo, without an account", async () => {
  logSome();
  const { files, page, data } = await download();
  expect(decodeURIComponent(shared!.url)).toMatch(/\/TasteDiary \d{4}-\d\d-\d\d\.zip$/);
  expect([...files.keys()]).toEqual([
    "photos/2026-01-02 Test Café 1.jpg",
    "photos/2026-01-02 Test Café 2.jpg",
    "My diary.html",
    "tastediary.json",
  ]);
  expect(words(files.get("photos/2026-01-02 Test Café 2.jpg")!)).toBe("two");
  expect(data.visits).toMatchObject([
    {
      visitedOn: "2026-01-02",
      score: 9.2,
      dishes: ["Flat white", "Fish & chips"],
      dishRatings: [{ dish: "Fish & chips", rating: "loved" }],
      people: ["Priya", "Mum"],
      pricePence: 780,
      note: "Window seat\n<b>Go early</b>",
      photos: ["photos/2026-01-02 Test Café 1.jpg", "photos/2026-01-02 Test Café 2.jpg"],
      photosMissing: 0,
    },
    { visitedOn: "2026-01-03", score: 4 },
  ]);
  expect(data.wants).toMatchObject([{ note: "Pies", link: pubPage }]);
  expect(data.places.map(({ name }: { name: string }) => name)).toEqual([
    "Test Café",
    "A/B: Shed",
    "Test Pub",
  ]);
  for (const text of [
    "Test Café",
    "1 Example St",
    "2 January 2026",
    "9.2 out of 10",
    "Flat white, Fish &amp; chips (Loved it)",
    "Priya and Mum",
    "£7.80",
    "&lt;b&gt;Go early&lt;/b&gt;",
    "A/B: Shed",
    "Test Pub",
    "Pies",
    '<a href="https://example.com/pub?a=1&amp;b=2">',
    'src="photos/2026-01-02%20Test%20Caf%C3%A9%201.jpg"',
  ]) {
    expect(page).toContain(text);
  }
  expect(page).not.toContain("<b>Go early");
});

it("gives every photo its own name, whatever its place is called", async () => {
  for (const name of ["A/B: Shed", "a b shed", "..", "☕".repeat(200)]) {
    saveVisit({
      place: { name, kind: "Bakery" },
      score: 5,
      visitedOn: "2026-01-02",
      photos: [photo("one"), photo("two")],
    });
  }
  const names = [...(await download()).files.keys()].filter((name) => name.endsWith(".jpg"));
  expect(new Set(names.map((name) => name.toLowerCase())).size).toBe(8);
  for (const name of names) {
    expect(name).toMatch(/^photos\/[^/\\:*?"<>|]+\.jpg$/);
    expect(new TextEncoder().encode(name).length).toBeLessThan(255);
  }
});

it("holds nothing that anyone else wrote, is called or took", async () => {
  const member = (id: string, name: string) => ({ id, name, photo: `${id}-face`, joined: true });
  const people = [member("p1", "Alex"), member("p2", "Zebedee")];
  const list = (id: string, name: string, ownerId: string) => ({
    id,
    name,
    audience: "people",
    ownerId,
    news: 0,
    people,
  });
  logSome();
  const [mine] = photoNames();
  const visitId = db.getAllSync<{ id: string }>("SELECT id FROM visits ORDER BY rowid")[0]!.id;
  const entry = (personId: string, id: string, name: string, photos: string[]) => ({
    id,
    personId,
    kind: "visit",
    addedAt: 5,
    body: {
      place: { name, kind: "Coffee", overtureId: "made-up-1" },
      visitedOn: "2026-01-02",
      score: 8,
      dishes: ["Zebra cake"],
      note: "Zany note",
      photos,
    },
    comments: [{ id: "c1", personId: "p2", words: "Zingy comment", at: 6 }],
    reactions: [{ personId: "p2", reaction: "yum", at: 6 }],
  });
  const answers: Record<string, unknown> = {
    "POST /sign-out": {},
    "POST /sign-in/code": { code: "one-time" },
    "POST /sign-in": {
      key: "secret-key",
      profile: { id: "p1", name: "Alex", photo: null, signIns: ["apple"] },
    },
    "GET /lists": {
      lists: [list("ours", "Date nights", "p1"), list("theirs", "Zebedee’s list", "p2")],
      invitations: [{ id: "asked", name: "Zoo trip", from: "Zebedee" }],
    },
    "GET /lists/ours/entries": {
      entries: [
        entry("p1", visitId, "Test Café", [mine!]),
        entry("p2", "z1", "Zinc Bar", ["zphoto.jpg"]),
      ],
      guests: [{ id: "p3", name: "Zora", photo: null }],
      more: false,
      asOf: 900,
    },
  };
  jest.spyOn(globalThis, "fetch").mockImplementation(async (address, options) => {
    const path = String(address).replace(/^https:\/\/[^/]+/, "");
    const answer = answers[`${options?.method ?? "GET"} ${path}`];
    if (!answer) throw new Error("no signal");
    return Response.json(answer);
  });
  jest.mocked(Apple.signInAsync).mockResolvedValue({ identityToken: "token" } as never);
  await act(async () => void (await signIn("apple")));
  await act(refreshLists);
  await act(() => refreshListContent("ours"));
  db.runSync("UPDATE visits SET lists = ? WHERE id = ?", ['["ours","theirs"]', visitId]);
  // The phone does hold what the file must leave out.
  expect(JSON.stringify(readListContent("ours"))).toContain("Zingy comment");

  const { files, page, data } = await download();
  expect(data.lists).toEqual([{ id: "ours", name: "Date nights", audience: "people" }]);
  expect(data.visits[0].lists).toEqual(["ours"]);
  expect(page).toContain("Date nights");
  expect([...files.keys()].filter((name) => name.endsWith(".jpg"))).toHaveLength(2);
  const everything = [...files].map(([name, file]) => `${name}\n${words(file)}`).join("\n");
  for (const theirs of [
    ...["Zebedee", "Zora", "Zebra cake", "Zany note", "Zingy comment", "Zinc Bar", "Zoo trip"],
    ...["theirs", "zphoto", "z1", "p2", "p3", "p1", "face", "yum", "secret-key"],
  ]) {
    expect(everything).not.toContain(theirs);
  }
});

it("says which photos aren't here, in the file and before it's made", async () => {
  logSome();
  const [first, second] = photoNames();
  new File(photoUri(first!)).delete();
  fetchPhotos([first!]);
  reloadPlaces();
  expect(photosNotHere()).toEqual({ coming: 1, lost: 0 });
  new File(photoUri(second!)).delete();
  reloadPlaces();
  expect(photosNotHere()).toEqual({ coming: 1, lost: 1 });
  const { files, page, data } = await download();
  expect([...files.keys()]).toEqual(["My diary.html", "tastediary.json"]);
  expect(data.visits[0]).toMatchObject({ photos: [], photosMissing: 2 });
  expect(page).toContain("2 photos weren’t on the phone when this was made");
  expect(page).not.toContain("<img");
});

it("holds one photo at a time, however long the diary is", async () => {
  for (let day = 0; day < 60; day += 1) {
    const photos = Array.from({ length: 6 }, (_, index) => photo(`${day}-${index}`.padEnd(5000)));
    saveVisit({ place: cafe, score: 5, visitedOn: "2026-01-02", photos });
  }
  const folder = new File(Paths.cache, "download").uri.replace("file://", "");
  const read = File.prototype.bytes;
  let given = 0;
  let held = 0;
  jest.spyOn(File.prototype, "bytes").mockImplementation(async function (this: File) {
    const bytes = await read.call(this);
    if (!this.uri.includes("/photos/")) return bytes;
    // Whatever was read before this one and isn't in the file yet.
    held = Math.max(held, given - statSync(`${folder}/${readdirSync(folder)[0]}`).size);
    given += bytes.length;
    return bytes;
  });
  expect((await download()).files.size).toBe(362);
  expect(given).toBeGreaterThan(0);
  expect(held).toBe(0);
});

it("leaves no file behind", async () => {
  logSome();
  action = "dismissedAction";
  await shareDiary();
  expect(new File(shared!.url).exists).toBe(false);

  // An app it was sent to may still be reading it.
  action = "sharedAction";
  jest.useFakeTimers();
  await shareDiary();
  expect(new File(shared!.url).exists).toBe(true);
  jest.advanceTimersByTime(5 * 60 * 1000);
  expect(new File(shared!.url).exists).toBe(false);

  // The app was closed before then.
  await shareDiary();
  expect(new File(shared!.url).exists).toBe(true);
  clearLeftoverPhotos();
  expect(new File(shared!.url).exists).toBe(false);

  jest.mocked(Share.share).mockImplementation(async (content) => {
    shared = { url: (content as { url: string }).url, bytes: new Uint8Array() };
    throw new Error("no share sheet");
  });
  await expect(shareDiary()).rejects.toThrow("no share sheet");
  expect(new File(shared!.url).exists).toBe(false);
});

it("shares nothing if the diary left the phone while the file was being made", async () => {
  logSome();
  const read = File.prototype.bytes;
  jest.spyOn(File.prototype, "bytes").mockImplementationOnce(async function (this: File) {
    const bytes = await read.call(this);
    await signOutAndClear();
    return bytes;
  });
  await shareDiary();
  expect(shared).toBeUndefined();
});

const press = (name: string) => fireEvent.press(screen.getByRole("button", { name }));
const agree = () =>
  act(async () => jest.mocked(Alert.alert).mock.lastCall![2]?.at(-1)?.onPress?.());

it("asks first in Settings, says what is in it, then opens the share sheet", async () => {
  logSome();
  new File(photoUri(photoNames()[0]!)).delete();
  fetchPhotos([photoNames()[0]!]);
  reloadPlaces();
  await renderRouter("./src/app", { initialUrl: "/settings" });
  await press("Download my diary");
  const [title, text] = jest.mocked(Alert.alert).mock.lastCall!;
  expect(title).toBe("Download my diary");
  expect(text).toMatch(/names of who you were with/);
  expect(text).toMatch(/1 photo isn’t on this phone yet/);
  expect(shared).toBeUndefined();
  await agree();
  expect(unzip(shared!.bytes).size).toBe(3);
  expect(screen.getByRole("button", { name: "Download my diary" })).toBeEnabled();
});

it("says so when the file can't be made", async () => {
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  jest.mocked(Share.share).mockRejectedValue(new Error("full"));
  await renderRouter("./src/app", { initialUrl: "/settings" });
  await press("Download my diary");
  expect(jest.mocked(Alert.alert).mock.lastCall![1]).not.toMatch(/phone yet/);
  await agree();
  expect(jest.mocked(Alert.alert).mock.lastCall![0]).toBe("Download failed");
  expect(screen.getByRole("button", { name: "Download my diary" })).toBeEnabled();
});
