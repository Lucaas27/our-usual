import type * as Apple from "expo-apple-authentication";
import type * as Constants from "expo-constants";
import type * as FileSystem from "expo-file-system";
import type * as SecureStore from "expo-secure-store";
import { Alert } from "react-native";
import type * as Account from "../src/account";
import type * as Database from "../src/db";
import type * as Outbox from "../src/outbox";
import type * as Photos from "../src/photos";
import type * as Places from "../src/places";
import type * as Records from "../src/records";
import type * as Sync from "../src/sync";

type Row = { id: string; kind: string; changedAt: number; body: any };
type Kept = Row & { seq: number };

/** Keeps diaries by the same rules as the real server, which has its own tests for them. */
class Server {
  rows = new Map<string, Kept>();
  photos = new Map<string, Uint8Array>();
  isDown = false;
  /** How many visits and places to try fit, and how many photos. */
  room = { entries: Infinity, photos: Infinity };
  asked: string[] = [];
  /** What it says to everything instead, signing in included. */
  instead: (() => Response) | undefined;
  /** It refuses a photo that holds just this. */
  refusesPhoto: string | undefined;
  /** Runs each time a photo has arrived. */
  meanwhilePhoto: (() => void) | undefined;
  /** Runs once, just before the next answer. */
  meanwhile: (() => void | Promise<void>) | undefined;
  /** How many changes it gives at once. */
  page = 2;
  private seq = 0;

  answer = async (address: unknown, options: RequestInit = {}): Promise<Response> => {
    const path = String(address).replace(/^https:\/\/[^/]+/, "");
    const { method = "GET", body, headers } = options;
    this.asked.push(`${method} ${path}`);
    if (this.isDown) throw new Error("no signal");
    if (this.instead) return this.instead();
    if (path === "/sign-in/code") return Response.json({ code: "one-time" });
    if (path === "/sign-in") {
      const { token } = JSON.parse(body as string) as { token: string };
      const profile = { id: token, name: "Sam", photo: null, signIns: ["apple"] };
      return Response.json({ key: `key-${token}`, profile });
    }
    if (path === "/sign-out") return new Response(null, { status: 204 });
    const person = String((headers as Record<string, string>).Authorization).split("-")[1]!;
    if (person === "nobody") return Response.json({ error: "signed_out" }, { status: 401 });
    const response = this.route(person, method, path, body);
    const { meanwhile } = this;
    this.meanwhile = undefined;
    await meanwhile?.();
    return response;
  };

  private route(person: string, method: string, path: string, body: unknown) {
    if (path === "/diary/changes") {
      const { changes } = JSON.parse(body as string) as { changes: Row[] };
      if (changes.some((change) => change.body?.note === "refuse me")) {
        return Response.json({ error: "invalid_changes" }, { status: 400 });
      }
      const refused: string[] = [];
      const late: object[] = [];
      for (const change of changes) {
        const key = `${person}/${change.id}`;
        const old = this.rows.get(key);
        const count = [...this.rows.values()].filter((row) => row.body).length;
        if (change.body && !old && count >= this.room.entries) {
          refused.push(change.id);
          continue;
        }
        const isGone = old?.kind === "visit" && old.body === null;
        if (!old || (change.changedAt > old.changedAt && !isGone)) {
          const isAhead = change.changedAt > Date.now() + 5 * 60 * 1000;
          const changedAt = isAhead ? Date.now() : change.changedAt;
          this.rows.set(key, { ...change, changedAt, seq: ++this.seq });
          const kept: string[] = change.body?.photos ?? [];
          for (const name of old?.body?.photos ?? []) {
            if (!kept.includes(name)) this.photos.delete(name);
          }
        } else if (old.changedAt > change.changedAt && !isGone) {
          late.push({ id: old.id, changedAt: old.changedAt, seq: old.seq });
        }
      }
      if (refused.length > 0) {
        return Response.json({ error: "account_full", refused }, { status: 413 });
      }
      return late.length > 0 ? Response.json({ late }) : new Response(null, { status: 204 });
    }
    if (path.startsWith("/diary/changes?since=")) {
      const since = Number(path.split("=")[1]);
      const all = [...this.rows]
        .filter(([key, { seq }]) => key.startsWith(`${person}/`) && seq > since)
        .map(([, row]) => row)
        .sort((a, b) => a.seq - b.seq);
      const page = all.slice(0, this.page);
      return Response.json({
        changes: page.map(({ id, kind, changedAt, body: kept }) => ({
          id,
          kind,
          changedAt,
          body: kept,
        })),
        next: page.at(-1)?.seq ?? since,
        more: all.length > this.page,
      });
    }
    const [, , , visit, , photo] = path.split("/");
    if (!this.rows.get(`${person}/${visit}`)?.body?.photos.includes(photo)) {
      return Response.json({ error: "no_photo" }, { status: 404 });
    }
    if (method === "PUT" && this.photos.size >= this.room.photos) {
      return Response.json({ error: "account_full" }, { status: 413 });
    }
    if (method === "PUT") {
      if (this.refusesPhoto && new TextDecoder().decode(body as Uint8Array) === this.refusesPhoto) {
        return Response.json({ error: "not_a_photo" }, { status: 400 });
      }
      this.photos.set(photo!, body as Uint8Array);
      this.meanwhilePhoto?.();
      return new Response(null, { status: 204 });
    }
    const file = this.photos.get(photo!);
    return file
      ? new Response(file as Uint8Array<ArrayBuffer>)
      : Response.json({ error: "not_here_yet" }, { status: 404 });
  }
}

let server: Server;
beforeEach(() => {
  // A retry that is still waiting when its test ends must never run.
  jest.useFakeTimers({
    doNotFake: ["Date", "nextTick", "queueMicrotask", "setImmediate", "clearImmediate"],
  });
  server = new Server();
  jest.spyOn(globalThis, "fetch").mockImplementation(server.answer as typeof fetch);
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

/** A phone of its own, with its own database, files and keychain. */
function newPhone(person?: string) {
  let phone!: ReturnType<typeof load>;
  const load = () => {
    const secure = require("expo-secure-store") as typeof SecureStore;
    if (person) {
      const profile = { id: person, name: "Sam", photo: null, signIns: ["apple"] };
      void secure.setItemAsync("account", JSON.stringify({ key: `key-${person}`, profile }));
    }
    const { File, Paths } = require("expo-file-system") as typeof FileSystem;
    const { default: constants } = require("expo-constants") as typeof Constants;
    const update = (version: string) => {
      constants.expoConfig!.version = version;
    };
    update("1.30.0");
    const account = require("../src/account") as typeof Account;
    const apple = require("expo-apple-authentication") as typeof Apple;
    return {
      /** Gives it another version of the app. */
      update,
      ...account,
      ...(require("../src/db") as typeof Database),
      ...(require("../src/outbox") as typeof Outbox),
      ...(require("../src/photos") as typeof Photos),
      ...(require("../src/places") as typeof Places),
      ...(require("../src/records") as typeof Records),
      ...(require("../src/sync") as typeof Sync),
      signInAs: (someone: string) => {
        jest.mocked(apple.signInAsync).mockResolvedValue({ identityToken: someone } as never);
        return account.signIn("apple");
      },
      apple,
      File,
      take: (text: string) => {
        const file = new File(Paths.cache, `${text}.jpg`);
        void file.write(new TextEncoder().encode(text));
        return file.uri;
      },
      see: (name: string, uri: string) => {
        const file = new File(uri);
        return file.exists ? file.textSync() : `${name} is missing`;
      },
    };
  };
  jest.isolateModules(() => {
    phone = load();
  });
  return phone;
}
type Phone = ReturnType<typeof newPhone>;

const cafe = {
  name: "Test Café",
  kind: "Coffee" as const,
  overtureId: "made-up-1",
  address: "1 Example St",
  position: { longitude: -2.24, latitude: 53.48 },
};
const pub = { name: "Test Pub", kind: "Pub or bar" as const };
const visits = (phone: Phone) => phone.readRecords().visits;
const wants = (phone: Phone) => {
  const { places, wants: all } = phone.readRecords();
  return all.map(({ placeId }) => places.find(({ id }) => id === placeId)!.name);
};
/** What a person would see, whatever the place's ID is on that phone. */
const diary = (phone: Phone) =>
  visits(phone)
    .map(({ placeId, ...visit }) => ({
      ...visit,
      place: phone.readRecords().places.find(({ id }) => id === placeId)!.name,
    }))
    .sort((a, b) => a.id.localeCompare(b.id));
const change = (phone: Phone, id: string, score: number) =>
  phone.changeVisit(id, { score, removedPhotos: [], newPhotos: [] });

it("brings everything back on a new phone, photos included", async () => {
  const old = newPhone("sam");
  old.saveVisit({
    place: cafe,
    score: 9.2,
    visitedOn: "2026-01-02",
    pricePence: 1850,
    note: "Window seat",
    dishes: ["Ramen", "Gyoza"],
    dishRatings: [{ dish: "Gyoza", rating: "not-again" }],
    people: ["Priya"],
    photos: [old.take("one"), old.take("two")],
  });
  old.saveVisit({ place: pub, score: 6 });
  old.saveWant({ name: "Test Bakery", kind: "Bakery", note: "Buns" });
  expect(old.isAllSaved()).toBe(false);
  await old.sync();
  expect(old.readStatus()).toMatchObject({ state: "quiet", unsent: 0, photosToSend: 0 });
  expect(old.isAllSaved()).toBe(true);

  const fresh = newPhone("sam");
  await fresh.sync();
  expect(diary(fresh)).toEqual(diary(old));
  expect(visits(fresh).map(({ dishRatings }) => dishRatings)).toContainEqual([
    { dish: "Gyoza", rating: "not-again" },
  ]);
  expect(fresh.readRecords().places).toHaveLength(3);
  expect(wants(fresh)).toEqual(["Test Bakery"]);
  expect(fresh.readRecords().wants[0]!.note).toBe("Buns");
  const { photos } = visits(fresh).find(({ note }) => note)!;
  expect(photos.map((name) => fresh.see(name, fresh.photoUri(name)))).toEqual(["one", "two"]);
  expect(fresh.readStatus().photosToFetch.size).toBe(0);
  expect(fresh.isAllSaved()).toBe(true);
});

it("looks through every place once for each page, not for each visit", async () => {
  const old = newPhone("sam");
  for (let count = 0; count < 12; count += 1) {
    old.saveVisit({ place: { ...pub, name: `Test Pub ${count}` }, score: 6 });
  }
  await old.sync();
  server.page = 6;
  const fresh = newPhone("sam");
  const read = jest.spyOn(fresh.db, "getAllSync");
  const write = jest.spyOn(fresh.db, "runSync");
  await fresh.sync();
  expect(diary(fresh)).toHaveLength(12);
  const times = (calls: unknown[][], sql: RegExp) =>
    calls.filter(([text]) => sql.test(text as string)).length;
  expect(times(read.mock.calls, /^SELECT id, name, overture_id FROM places$/)).toBe(2);
  expect(times(read.mock.calls, /FROM wants JOIN places ON places.id = wants.place_id$/)).toBe(0);
  expect(times(write.mock.calls, /^DELETE FROM places WHERE id NOT IN/)).toBe(2);
});

it("looks for no photo that a new phone can't have yet", async () => {
  const old = newPhone("sam");
  const photos = Array.from({ length: 6 }, (_, index) => old.take(`${index}`));
  old.saveVisit({ place: cafe, score: 5, photos });
  await old.sync();
  const fresh = newPhone("sam");
  server.photos.clear();
  // What a file and a folder have in common.
  const look = jest.spyOn(Object.getPrototypeOf(fresh.File.prototype), "exists", "get");
  await fresh.sync();
  expect(fresh.readStatus().photosToFetch.size).toBe(6);
  // Whether there is a folder of photos at all.
  expect(look).toHaveBeenCalledTimes(1);
  look.mockRestore();
});

it("reads the whole list of photos no more often when there are more of them", async () => {
  const old = newPhone("sam");
  const lists = async (phone: Phone) => {
    const read = jest.spyOn(phone.db, "getAllSync");
    await phone.sync();
    const whole = read.mock.calls.filter(([sql]) =>
      /FROM photo_jobs JOIN photos.*ORDER BY/s.test(sql),
    );
    read.mockRestore();
    return whole.length;
  };
  const log = (count: number) => {
    const photos = Array.from({ length: count }, (_, index) => old.take(`${count}-${index}`));
    old.saveVisit({ place: cafe, score: 5, photos });
  };
  await old.sync();
  log(1);
  const toSendOne = await lists(old);
  const one = newPhone("sam");
  const toFetchOne = await lists(one);
  log(6);
  expect(await lists(old)).toBe(toSendOne);
  expect(await lists(one)).toBe(toFetchOne);
  expect(one.readStatus()).toMatchObject({ photosToFetch: new Set(), photosToSend: 0 });
});

it("doesn't read the diary when there is nothing to send", async () => {
  const phone = newPhone("sam");
  phone.saveVisit({ place: cafe, score: 5 });
  await phone.sync();
  const read = jest.spyOn(phone.db, "getAllSync");
  await phone.sync();
  expect(read.mock.calls.filter(([sql]) => sql.startsWith("SELECT * FROM visits"))).toEqual([]);
  read.mockRestore();
});

it("counts the photos that still have to go as each one goes, whatever else happens", async () => {
  const phone = newPhone("sam");
  phone.saveVisit({ place: pub, score: 4, photos: [phone.take("gone"), phone.take("too")] });
  phone.saveVisit({ place: cafe, score: 5, photos: [phone.take("one"), phone.take("two")] });
  const seen: number[] = [];
  server.meanwhilePhoto = () => {
    // The first one's visit goes while it is on its way, and takes the one that waits with it.
    const old = visits(phone).find(({ score }) => score === 4);
    if (old) phone.deleteVisit(old.id);
    seen.push(phone.readStatus().photosToSend);
  };
  await phone.sync();
  // One on its way counts until it has arrived.
  expect(seen).toEqual([2, 2, 1]);
  expect(phone.readStatus().photosToSend).toBe(0);
});

it("finds a place again after its last visit went, or after a visit it couldn't take", async () => {
  const old = newPhone("sam");
  old.saveVisit({ place: pub, score: 5 });
  await old.sync();
  const other = newPhone("sam");
  await other.sync();
  // One page then says that its only visit is gone, and brings others.
  old.deleteVisit(visits(old)[0]!.id);
  old.saveVisit({ place: { ...pub, kind: "Bakery", address: "2 Example St" }, score: 6 });
  await old.sync();
  const last = [...server.rows.values()].at(-1)!;
  const add = (id: string, seq: number, name: string, photos: string[]) => {
    const place = { ...last.body.place, id: name, name };
    server.rows.set(`sam/${id}`, { ...last, id, seq, body: { ...last.body, place, photos } });
  };
  add("first", 100, "Bar", ["one.jpg"]);
  // The database refuses a photo that another visit has, once this visit's place is already added.
  add("second", 101, "Deli", ["one.jpg"]);
  add("third", 102, "Deli", []);
  server.page = 10;
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  await other.sync();
  expect(other.readRecords().places.map(({ name, address }) => [name, address])).toEqual([
    [pub.name, "2 Example St"],
    ["Bar", "2 Example St"],
    ["Deli", "2 Example St"],
  ]);
  expect(diary(other).map(({ place }) => place)).toEqual(
    expect.arrayContaining([pub.name, "Bar", "Deli"]),
  );
  expect(other.readStatus().unread.visits).toBe(1);
});

it("keeps logging without signal, and sends it when there is some", async () => {
  const phone = newPhone("sam");
  server.isDown = true;
  phone.saveVisit({ place: cafe, score: 8, photos: [phone.take("one")] });
  await phone.sync();
  expect(phone.readStatus()).toMatchObject({ state: "behind", unsent: 1, photosToSend: 1 });
  server.isDown = false;
  await phone.sync();
  expect(phone.readStatus()).toMatchObject({ state: "quiet", unsent: 0, photosToSend: 0 });
  expect([...server.photos.values()].map((photo) => new TextDecoder().decode(photo))).toEqual([
    "one",
  ]);
});

it("sends visits logged before anyone signed in", async () => {
  const phone = newPhone();
  phone.saveVisit({ place: cafe, score: 8 });
  await phone.sync();
  expect(server.asked).toEqual([]);
  expect(phone.readStatus().unsent).toBe(1);
});

it("adds a phone's own visits to the account, and loses nothing on either side", async () => {
  const old = newPhone("sam");
  old.saveVisit({ place: cafe, score: 9 });
  await old.sync();
  const other = newPhone("sam");
  other.saveVisit({ place: { ...cafe }, score: 5 });
  other.saveVisit({ place: { ...pub, name: "test pub" }, score: 4 });
  await other.sync();
  await old.sync();
  expect(diary(old)).toHaveLength(3);
  expect(diary(other)).toEqual(diary(old));
  // The same café was typed in on both phones, and it is still one place on each.
  expect(old.readRecords().places).toHaveLength(2);
  expect(other.readRecords().places).toHaveLength(2);
});

it("keeps the latest change when two phones change the same visit", async () => {
  const [one, two] = [newPhone("sam"), newPhone("sam")];
  one.saveVisit({ place: cafe, score: 5 });
  await one.sync();
  await two.sync();
  const { id } = visits(one)[0]!;
  const now = jest.spyOn(Date, "now");
  const start = Date.now();
  now.mockReturnValue(start + 2000);
  change(two, id, 9);
  now.mockReturnValue(start + 1000);
  change(one, id, 2);
  // The later change arrives first, so arriving last mustn't be what counts.
  await two.sync();
  await one.sync();
  await two.sync();
  expect(visits(one)[0]!.score).toBe(9);
  expect(visits(two)[0]!.score).toBe(9);
  expect(one.isAllSaved()).toBe(true);
});

it("adds a place to try again, even if it was taken off by a clock that is ahead", async () => {
  const [one, two] = [newPhone("sam"), newPhone("sam")];
  one.saveWant(pub);
  await one.sync();
  await two.sync();
  const clock = jest.spyOn(Date, "now").mockReturnValue(Date.now() + 4 * 60 * 1000);
  two.removeWant(two.readRecords().places[0]!.id);
  clock.mockRestore();
  await two.sync();
  await one.sync();
  expect(wants(one)).toEqual([]);

  one.saveWant(pub);
  await one.sync();
  // Passed over by the account, so it still has to go.
  expect(one.isAllSaved()).toBe(false);
  await one.sync();
  expect(one.isAllSaved()).toBe(true);
  await two.sync();
  expect(wants(one)).toEqual([pub.name]);
  expect(wants(two)).toEqual([pub.name]);
});

it("lets the other phone's later change win over one from a clock a year ahead", async () => {
  const [one, two] = [newPhone("sam"), newPhone("sam")];
  one.saveVisit({ place: cafe, score: 5 });
  await one.sync();
  await two.sync();
  const { id } = visits(one)[0]!;
  const clock = jest.spyOn(Date, "now").mockReturnValue(Date.now() + 365 * 24 * 60 * 60 * 1000);
  change(two, id, 2);
  clock.mockRestore();
  await two.sync();
  await one.sync();
  expect(visits(one)[0]!.score).toBe(2);
  change(one, id, 9);
  await one.sync();
  await two.sync();
  expect(visits(two)[0]!.score).toBe(9);
  expect(two.isAllSaved()).toBe(true);
});

it("changes a place's kind on every phone, and keeps the last one chosen", async () => {
  const [one, two] = [newPhone("sam"), newPhone("sam")];
  one.saveVisit({ place: cafe, score: 7 });
  one.saveVisit({ place: cafe, score: 8 });
  one.saveWant({ name: "Test Pub", kind: "Pub or bar" });
  await one.sync();
  await two.sync();
  const kinds = (phone: Phone) =>
    phone
      .readRecords()
      .places.map(({ name, kind }) => `${name}: ${kind}`)
      .sort();
  for (const { id, name } of one.readRecords().places) {
    one.changeKind(id, name === "Test Pub" ? "Restaurant" : "Bakery");
  }
  // The other phone hasn't heard, and logs another visit with the old kind before it does.
  await one.sync();
  two.saveVisit({ place: cafe, score: 9 });
  two.changeKind(two.readRecords().places.find(({ name }) => name === cafe.name)!.id, "Takeaway");
  await two.sync();
  await one.sync();
  const expected = ["Test Café: Takeaway", "Test Pub: Restaurant"];
  expect(kinds(two)).toEqual(expected);
  expect(kinds(one)).toEqual(expected);
  const three = newPhone("sam");
  await three.sync();
  expect(kinds(three)).toEqual(expected);
  expect(one.readRecords().visits).toHaveLength(3);
});

it("doesn't let an older visit bring back a place's old kind", async () => {
  const [one, two] = [newPhone("sam"), newPhone("sam")];
  one.saveVisit({ place: cafe, score: 7 });
  await one.sync();
  await two.sync();
  // Saved without signal, before the other phone changes the kind, and sent after.
  two.saveVisit({ place: cafe, score: 9 });
  const later = Date.now() + 5000;
  const clock = jest.spyOn(Date, "now").mockReturnValue(later);
  one.changeKind(one.readRecords().places[0]!.id, "Bakery");
  clock.mockRestore();
  await one.sync();
  await two.sync();
  await one.sync();
  const three = newPhone("sam");
  await three.sync();
  for (const phone of [one, two, three]) {
    expect(phone.readRecords().places.map(({ kind }) => kind)).toEqual(["Bakery"]);
  }
});

it("counts a change as later even when that phone's clock is slow", async () => {
  const [one, two] = [newPhone("sam"), newPhone("sam")];
  one.saveVisit({ place: cafe, score: 5 });
  await one.sync();
  await two.sync();
  jest.spyOn(Date, "now").mockReturnValue(1000);
  change(two, visits(two)[0]!.id, 9);
  await two.sync();
  await one.sync();
  expect(visits(one)[0]!.score).toBe(9);
});

it("deletes a visit and its photos from the other phones, and it stays deleted", async () => {
  const [one, two] = [newPhone("sam"), newPhone("sam")];
  one.saveVisit({ place: cafe, score: 5, photos: [one.take("one")] });
  await one.sync();
  await two.sync();
  const { id, photos } = visits(two)[0]!;
  one.deleteVisit(id);
  await one.sync();
  await two.sync();
  expect(two.readRecords()).toEqual({ places: [], visits: [], wants: [] });
  expect(two.see("one", two.photoUri(photos[0]!))).toBe("one is missing");
  await two.sync();
  await one.sync();
  expect(visits(one)).toEqual([]);
  expect(visits(newPhone("sam"))).toEqual([]);
});

it("passes on added and removed photos", async () => {
  const [one, two] = [newPhone("sam"), newPhone("sam")];
  one.saveVisit({ place: cafe, score: 5, photos: [one.take("old"), one.take("kept")] });
  await one.sync();
  await two.sync();
  const { id, photos } = visits(one)[0]!;
  one.changeVisit(id, { score: 5, removedPhotos: [photos[0]!], newPhotos: [one.take("new")] });
  await one.sync();
  await two.sync();
  const now = visits(two)[0]!.photos;
  expect(now.map((name) => two.see(name, two.photoUri(name)))).toEqual(["kept", "new"]);
  expect(two.see("old", two.photoUri(photos[0]!))).toBe("old is missing");
});

it("waits for a photo that the other phone hasn't sent yet", async () => {
  const [one, two] = [newPhone("sam"), newPhone("sam")];
  one.saveVisit({ place: cafe, score: 5, photos: [one.take("one")] });
  await one.sync();
  const [[name, photo]] = [...server.photos] as [[string, Uint8Array]];
  server.photos.clear();
  await two.sync();
  expect([...two.readStatus().photosToFetch]).toEqual([name]);
  expect(two.isAllSaved()).toBe(true);
  server.photos.set(name, photo);
  await two.sync();
  expect(two.see(name, two.photoUri(name))).toBe("one");
});

describe("a photo that never reached the account", () => {
  const day = 24 * 60 * 60 * 1000;
  async function waitFor(phone: Phone, days: number) {
    const now = jest.spyOn(Date, "now").mockReturnValue(new Date().getTime() + days * day);
    server.asked = [];
    await phone.sync();
    now.mockRestore();
    return server.asked.filter((asked) => asked.includes("/photos/")).length;
  }

  it("is waited for only so long, then asked for once a day", async () => {
    const [one, two] = [newPhone("sam"), newPhone("sam")];
    one.saveVisit({ place: cafe, score: 5, photos: [one.take("one")] });
    await one.sync();
    const [[name, photo]] = [...server.photos] as [[string, Uint8Array]];
    server.photos.clear();
    expect(await waitFor(two, 0)).toBe(1);
    expect(await waitFor(two, 2.9)).toBe(1);
    expect(two.readStatus().photosToFetch.size).toBe(1);
    expect(two.readStatus().photosMissing.size).toBe(0);

    expect(await waitFor(two, 3.1)).toBe(0);
    expect(two.readStatus().photosToFetch.size).toBe(0);
    expect([...two.readStatus().photosMissing]).toEqual([name]);
    expect(await waitFor(two, 4)).toBe(1);
    expect(await waitFor(two, 4.1)).toBe(0);
    expect([...two.readStatus().photosMissing]).toEqual([name]);

    // The phone that took it was only switched off.
    server.photos.set(name, photo);
    expect(await waitFor(two, 5.1)).toBe(1);
    expect(two.readStatus().photosMissing.size).toBe(0);
    expect(two.see(name, two.photoUri(name))).toBe("one");
  });

  it("leaves its visit when the phone that took it has lost it", async () => {
    const [one, two] = [newPhone("sam"), newPhone("sam")];
    server.isDown = true;
    one.saveVisit({ place: cafe, score: 5, photos: [one.take("lost"), one.take("kept")] });
    await one.sync();
    const [lost, kept] = visits(one)[0]!.photos;
    one.deletePhoto(one.photoUri(lost!));
    server.isDown = false;
    await one.sync();
    await two.sync();
    for (const phone of [one, two]) {
      expect(visits(phone)[0]!.photos).toEqual([kept]);
      expect(phone.readStatus()).toMatchObject({ unsent: 0, photosToSend: 0 });
      expect(phone.readStatus().photosToFetch.size).toBe(0);
    }
  });

  it("comes back to the phone that lost it, if the account has it after all", async () => {
    const phone = newPhone("sam");
    phone.saveVisit({ place: cafe, score: 5, photos: [phone.take("one")] });
    await phone.sync();
    const [name] = visits(phone)[0]!.photos;
    phone.deletePhoto(phone.photoUri(name!));
    phone.sendPhotos([name!]);
    await phone.sync();
    expect(visits(phone)[0]!.photos).toEqual([name]);
    expect(phone.see(name!, phone.photoUri(name!))).toBe("one");
    expect(phone.isAllSaved()).toBe(true);
  });
});

it("doesn't lose a change made while the one before was being sent", async () => {
  const [one, two] = [newPhone("sam"), newPhone("sam")];
  one.saveVisit({ place: cafe, score: 5 });
  server.meanwhile = () => change(one, visits(one)[0]!.id, 7);
  await one.sync();
  expect(visits(one)[0]!.score).toBe(7);
  await one.sync();
  await two.sync();
  expect(visits(two)[0]!.score).toBe(7);
});

it("moves a place from want to try to been on every phone", async () => {
  const [one, two] = [newPhone("sam"), newPhone("sam")];
  one.saveWant(cafe);
  one.saveWant(pub);
  await one.sync();
  await two.sync();
  expect(wants(two)).toHaveLength(2);
  two.saveVisit({ place: cafe, score: 8 });
  await two.sync();
  await one.sync();
  expect(wants(one)).toEqual(["Test Pub"]);

  // One phone adds a place that the other has already been to.
  const three = newPhone("sam");
  three.saveWant(cafe);
  await three.sync();
  await one.sync();
  expect(wants(three)).toEqual(["Test Pub"]);
  expect(wants(one)).toEqual(["Test Pub"]);
  const last = newPhone("sam");
  await last.sync();
  expect(wants(last)).toEqual(["Test Pub"]);
  expect(visits(last)).toHaveLength(1);
});

it("sends the rest when the account can't take one", async () => {
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  const phone = newPhone("sam");
  phone.saveVisit({ place: cafe, score: 5, note: "refuse me" });
  phone.saveVisit({ place: pub, score: 6 });
  await phone.sync();
  expect(phone.readStatus()).toMatchObject({ unsent: 1, full: undefined });
  expect(server.rows.size).toBe(1);
  expect(visits(phone)).toHaveLength(2);
  // It isn't sent each time, but is once it changes.
  const before = server.asked.length;
  await phone.sync();
  expect(server.asked.slice(before)).not.toContain("POST /diary/changes");
  const [bad] = visits(phone).filter(({ note }) => note);
  phone.changeVisit(bad!.id, { score: 5, removedPhotos: [], newPhotos: [] });
  await phone.sync();
  expect(phone.readStatus().unsent).toBe(0);
});

it("keeps a photo that the account refuses, sends the others, and leaves it for the next start", async () => {
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  const phone = newPhone("sam");
  const uploads = () => server.asked.filter((one) => one.startsWith("PUT")).length;
  server.refusesPhoto = "bad";
  phone.saveVisit({ place: cafe, score: 5, photos: [phone.take("bad"), phone.take("good")] });
  await phone.sync();
  expect(phone.readStatus()).toMatchObject({ state: "quiet", unsent: 0, photosToSend: 1 });
  expect(server.photos.size).toBe(1);
  const [bad] = visits(phone)[0]!.photos;
  expect(phone.see(bad!, phone.photoUri(bad!))).toBe("bad");

  const before = uploads();
  await phone.sync();
  expect(uploads()).toBe(before);
  phone.saveVisit({ place: pub, score: 6, photos: [phone.take("next")] });
  await phone.sync();
  expect(server.photos.size).toBe(2);
  // It is still on the list, which is what the app reads when it opens again.
  expect(phone.photoJobs()).toMatchObject([{ file: bad, job: "send" }]);
});

describe("when the server goes wrong", () => {
  const broken = () => Response.json({ error: "broken" }, { status: 500 });

  it("keeps everything, and tries again after longer and longer waits", async () => {
    const phone = newPhone("sam");
    phone.saveVisit({ place: cafe, score: 5, photos: [phone.take("one")] });
    server.instead = broken;
    await phone.sync();
    expect(phone.readStatus()).toMatchObject({ state: "behind", unsent: 1, photosToSend: 1 });

    const sent = () => server.asked.filter((one) => one === "POST /diary/changes").length;
    for (const seconds of [10, 30, 60, 300, 300]) {
      const before = sent();
      await jest.advanceTimersByTimeAsync(seconds * 1000 - 1);
      expect(sent()).toBe(before);
      await jest.advanceTimersByTimeAsync(1);
      expect(sent()).toBe(before + 1);
    }
    expect(visits(phone)).toHaveLength(1);

    server.instead = undefined;
    await phone.sync();
    expect(phone.readStatus()).toMatchObject({ state: "quiet", unsent: 0, photosToSend: 0 });
    expect(server.photos.size).toBe(1);

    // The next time it goes wrong, the waits start again from the shortest.
    server.instead = broken;
    await phone.sync();
    const before = server.asked.length;
    await jest.advanceTimersByTimeAsync(9_999);
    expect(server.asked).toHaveLength(before);
    await jest.advanceTimersByTimeAsync(1);
    expect(server.asked.length).toBeGreaterThan(before);
  });

  it("finishes later when it stops halfway through the photos", async () => {
    const phone = newPhone("sam");
    phone.saveVisit({ place: cafe, score: 5, photos: [phone.take("one"), phone.take("two")] });
    server.meanwhilePhoto = () => {
      server.instead = broken;
    };
    await phone.sync();
    expect(phone.readStatus()).toMatchObject({ state: "behind", unsent: 0, photosToSend: 1 });
    server.instead = undefined;
    await phone.sync();
    expect(phone.isAllSaved()).toBe(true);
    expect(server.photos.size).toBe(2);
  });
});

it("sends a change again when its answer is lost, and ends up with it once", async () => {
  const [one, two] = [newPhone("sam"), newPhone("sam")];
  const lost = () => {
    throw new Error("no signal");
  };
  one.saveVisit({ place: cafe, score: 5 });
  server.meanwhile = lost;
  await one.sync();
  expect(server.rows.size).toBe(1);
  expect(one.readStatus()).toMatchObject({ state: "behind", unsent: 1 });
  await one.sync();
  await two.sync();
  expect(one.isAllSaved()).toBe(true);
  expect(diary(one)).toHaveLength(1);
  expect(diary(two)).toEqual(diary(one));

  // The same for a visit that is deleted.
  one.deleteVisit(visits(one)[0]!.id);
  server.meanwhile = lost;
  await one.sync();
  expect(one.readStatus().unsent).toBe(1);
  await one.sync();
  await two.sync();
  expect(one.isAllSaved()).toBe(true);
  expect(visits(one)).toEqual([]);
  expect(visits(two)).toEqual([]);
});

describe("a full account", () => {
  const sent = () => server.asked.filter((one) => one === "POST /diary/changes").length;
  const uploads = () => server.asked.filter((one) => one.startsWith("PUT")).length;
  const kept = () => [...server.rows.values()].filter(({ body }) => body).length;

  it("keeps new visits on the phone, and asks again only once there may be room", async () => {
    server.room.entries = 1;
    const phone = newPhone("sam");
    phone.saveVisit({ place: cafe, score: 5, photos: [phone.take("one")] });
    phone.saveVisit({ place: pub, score: 6, photos: [phone.take("two")] });
    await phone.sync();
    expect(phone.readStatus()).toMatchObject({ state: "quiet", unsent: 1, full: "visits" });
    expect(visits(phone)).toHaveLength(2);
    expect(server.photos.size).toBe(1);

    const [before, photosBefore] = [sent(), uploads()];
    await phone.sync();
    await phone.sync();
    expect([sent(), uploads()]).toEqual([before, photosBefore]);

    // Another new one is refused as well, without sending the first again.
    phone.saveVisit({ place: cafe, score: 7 });
    await phone.sync();
    expect(sent()).toBe(before + 1);
    expect(phone.readStatus().unsent).toBe(2);

    server.room.entries = 2;
    phone.deleteVisit(visits(phone).find(({ score }) => score === 5)!.id);
    await phone.sync();
    expect(phone.readStatus()).toMatchObject({ unsent: 0, photosToSend: 0, full: undefined });
    expect(kept()).toBe(2);
    expect(server.photos.size).toBe(1);
  });

  it("still changes what it has, and hears what another phone deleted", async () => {
    server.room.entries = 1;
    const [phone, other] = [newPhone("sam"), newPhone("sam")];
    phone.saveVisit({ place: cafe, score: 5 });
    await phone.sync();
    await other.sync();
    phone.saveVisit({ place: pub, score: 6 });
    const [old] = visits(phone).filter(({ score }) => score === 5);
    phone.changeVisit(old!.id, { score: 9, removedPhotos: [], newPhotos: [] });
    await phone.sync();
    expect(phone.readStatus()).toMatchObject({ unsent: 1, full: "visits" });
    expect(server.rows.get(`sam/${old!.id}`)!.body.score).toBe(9);

    other.deleteVisit(old!.id);
    await other.sync();
    await phone.sync();
    expect(phone.readStatus()).toMatchObject({ unsent: 0, full: undefined });
    expect(visits(phone).map(({ score }) => score)).toEqual([6]);
  });

  it("saves visits without their photos when only photos don't fit", async () => {
    server.room.photos = 1;
    const phone = newPhone("sam");
    phone.saveVisit({ place: cafe, score: 5, photos: [phone.take("one")] });
    await phone.sync();
    phone.saveVisit({ place: pub, score: 6, photos: [phone.take("two"), phone.take("three")] });
    await phone.sync();
    expect(phone.readStatus()).toMatchObject({ unsent: 0, photosToSend: 2, full: "photos" });
    expect(kept()).toBe(2);
    const before = uploads();
    await phone.sync();
    expect(uploads()).toBe(before);

    phone.deleteVisit(visits(phone).find(({ score }) => score === 5)!.id);
    server.room.photos = 2;
    await phone.sync();
    expect(phone.readStatus()).toMatchObject({ photosToSend: 0, full: undefined });
  });

  it("tries again when the app is opened again, and starts afresh for another person", async () => {
    server.room.entries = 0;
    const phone = newPhone("sam");
    phone.saveVisit({ place: cafe, score: 5 });
    await phone.sync();
    expect(phone.readStatus().full).toBe("visits");
    await phone.signOutAndClear();
    expect(phone.readStatus().full).toBeUndefined();
  });
});

it("gives each photo a name that the account takes", () => {
  const phone = newPhone();
  phone.saveVisit({ place: cafe, score: 5, photos: [phone.take("odd name (1)")] });
  expect(visits(phone)[0]!.photos[0]).toMatch(/^[0-9a-f]{32}\.jpg$/);
});

it("leaves out what it can't read, and brings back the rest", async () => {
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  const old = newPhone("sam");
  old.saveVisit({ place: cafe, score: 5 });
  await old.sync();
  const [[key, row]] = [...server.rows] as [[string, Kept]];
  const odd = { ...row, id: "odd", seq: 0.5, body: { ...row.body, photos: ["../../x.jpg"] } };
  server.rows.set(`${key.split("/")[0]}/odd`, odd);
  const fresh = newPhone("sam");
  await fresh.sync();
  expect(visits(fresh).map(({ id }) => id)).toEqual([row.id]);
});

describe("what this phone can't take from the account", () => {
  beforeEach(() => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  });
  const inAccount = (id: string) => server.rows.get(`sam/${id}`)!;
  const asks = () => server.asked.filter((asked) => asked.includes("?since="));
  /** Three visits, the first of a kind of place that only a newer app knows. */
  async function withOneFromNewer() {
    const old = newPhone("sam");
    for (const score of [5, 6, 7]) old.saveVisit({ place: pub, score, visitedOn: "2026-01-02" });
    await old.sync();
    const [odd] = visits(old);
    const { place } = inAccount(odd!.id).body;
    inAccount(odd!.id).body.place = { ...place, id: "odd-place", name: "Test Van", kind: "Van" };
    return { odd: odd!, place };
  }

  it("is counted, and asked for again once after an update, until it can be read", async () => {
    const { odd, place } = await withOneFromNewer();
    const phone = newPhone("sam");
    await phone.sync();
    expect(visits(phone).map(({ score }) => score)).toEqual([6, 7]);
    expect(phone.readStatus().unread).toEqual({ visits: 1, wants: 0 });

    // The same version would only fail again.
    server.asked = [];
    await phone.sync();
    expect(asks()).toEqual(["GET /diary/changes?since=3"]);

    // A newer one goes back, but still can't read it.
    phone.update("1.31.0");
    server.asked = [];
    await phone.sync();
    expect(asks()[0]).toBe("GET /diary/changes?since=0");
    expect(phone.readStatus().unread.visits).toBe(1);
    server.asked = [];
    await phone.sync();
    expect(asks()).toEqual(["GET /diary/changes?since=3"]);

    // The next one can. What was changed here since isn't undone by reading everything again.
    const mine = visits(phone).find(({ score }) => score === 6)!;
    change(phone, mine.id, 9);
    inAccount(odd.id).body.place = place;
    phone.update("1.32.0");
    await phone.sync();
    expect(visits(phone).map(({ score }) => score)).toEqual(expect.arrayContaining([5, 9, 7]));
    expect(phone.readStatus().unread).toEqual({ visits: 0, wants: 0 });
  });

  it("is forgotten once it is deleted, or when the diary leaves the phone", async () => {
    const { odd } = await withOneFromNewer();
    const phone = newPhone("sam");
    await phone.sync();
    Object.assign(inAccount(odd.id), { body: null, changedAt: Date.now() + 1000, seq: 99 });
    await phone.sync();
    expect(phone.readStatus().unread.visits).toBe(0);

    const other = newPhone("sam");
    await withOneFromNewer();
    await other.sync();
    expect(other.readStatus().unread.visits).toBe(1);
    await other.signOutAndClear();
    expect(other.readStatus().unread.visits).toBe(0);
  });

  it("holds up nothing else when a visit names a photo that another visit has", async () => {
    const old = newPhone("sam");
    const log = (score: number, photo: string) =>
      old.saveVisit({ place: cafe, score, photos: [old.take(photo)] });
    for (const [score, photo] of [
      [5, "one"],
      [6, "two"],
      [7, "three"],
    ] as const)
      log(score, photo);
    await old.sync();
    const [first, second] = visits(old);
    inAccount(second!.id).body.photos = [...first!.photos];

    const phone = newPhone("sam");
    phone.saveVisit({ place: pub, score: 3, photos: [phone.take("mine")] });
    await phone.sync();
    expect(
      visits(phone)
        .map(({ score }) => score)
        .sort(),
    ).toEqual([3, 5, 7]);
    expect(phone.accountHere()!.seen).toBe(4);
    expect(phone.readStatus()).toMatchObject({
      state: "quiet",
      unsent: 0,
      photosToSend: 0,
      unread: { visits: 1, wants: 0 },
    });
    expect(phone.readStatus().photosToFetch.size).toBe(0);
    expect(server.photos.size).toBe(4);
  });

  it("leaves a visit that is here as it was when its newer self can't be read", async () => {
    const old = newPhone("sam");
    for (const score of [5, 6])
      old.saveVisit({ place: cafe, score, photos: [old.take(`${score}`)] });
    await old.sync();
    const phone = newPhone("sam");
    await phone.sync();
    const [first, second] = visits(old);
    const row = inAccount(second!.id);
    const body = { ...row.body, score: 9, photos: [...first!.photos] };
    Object.assign(row, { body, changedAt: Date.now() + 1000, seq: 99 });
    await phone.sync();
    expect(diary(phone)).toEqual(diary(old));
    const [name] = second!.photos;
    expect(phone.see(name!, phone.photoUri(name!))).toBe("6");
  });

  it("includes a visit that names one photo twice", async () => {
    const old = newPhone("sam");
    old.saveVisit({ place: cafe, score: 5, photos: [old.take("one")] });
    await old.sync();
    const [visit] = visits(old);
    inAccount(visit!.id).body.photos = [...visit!.photos, ...visit!.photos];
    const phone = newPhone("sam");
    await phone.sync();
    expect(visits(phone)).toEqual([]);
    expect(phone.readStatus().unread.visits).toBe(1);
  });
});

describe("details that a newer version of the app added", () => {
  const newer = { mood: "sunny", tags: { quiet: true } };
  const inAccount = (id: string) => server.rows.get(`sam/${id}`)!;
  /** Someone's other phone has a newer app, which says more about a visit and its place. */
  async function visitFromNewer() {
    const old = newPhone("sam");
    old.saveVisit({ place: cafe, score: 7, note: "Nice" });
    await old.sync();
    const [visit] = visits(old);
    const row = inAccount(visit!.id);
    row.body = { ...row.body, ...newer, place: { ...row.body.place, cuisine: "Test" } };
    const phone = newPhone("sam");
    await phone.sync();
    return { phone, id: visit!.id };
  }

  it("stay when this version changes the visit", async () => {
    const { phone, id } = await visitFromNewer();
    change(phone, id, 9);
    await phone.sync();
    expect(inAccount(id).body).toMatchObject({ ...newer, score: 9, place: { cuisine: "Test" } });
    // What this version does know about still goes when someone takes it away.
    expect(inAccount(id).body).not.toHaveProperty("note");
  });

  it("stay when this version changes the kind of place", async () => {
    const { phone, id } = await visitFromNewer();
    phone.changeKind(phone.readRecords().places[0]!.id, "Restaurant");
    await phone.sync();
    expect(inAccount(id).body).toMatchObject({
      ...newer,
      place: { cuisine: "Test", kind: "Restaurant" },
    });
  });

  it("stay on a place to try", async () => {
    const old = newPhone("sam");
    old.saveWant({ ...cafe, note: "Buns" });
    await old.sync();
    const row = inAccount("place:made-up-1");
    row.body = { ...row.body, ...newer, place: { ...row.body.place, cuisine: "Test" } };
    const phone = newPhone("sam");
    await phone.sync();
    phone.putWantInList(phone.readRecords().places[0]!.id, "a-list", true);
    await phone.sync();
    expect(inAccount("place:made-up-1").body).toMatchObject({
      ...newer,
      note: "Buns",
      lists: ["a-list"],
      place: { cuisine: "Test" },
    });
  });

  it("become a place's own page once this version knows about it, and never a visit's", async () => {
    const link = "https://example.com/buns";
    const old = newPhone("sam");
    old.saveWant({ ...cafe, link });
    old.saveVisit({ place: pub, score: 7 });
    await old.sync();
    expect(inAccount("place:made-up-1").body).toMatchObject({ link });
    const { id } = visits(old)[0]!;
    inAccount(id).body.link = "from a later version";

    const phone = newPhone("sam");
    await phone.sync();
    expect(phone.readRecords().wants).toMatchObject([{ link }]);
    phone.putWantInList(phone.readRecords().wants[0]!.placeId, "a-list", true);
    change(phone, id, 8);
    await phone.sync();
    expect(inAccount("place:made-up-1").body).toMatchObject({ link, lists: ["a-list"] });
    expect(inAccount(id).body).toMatchObject({ link: "from a later version", score: 8 });
  });

  it("become ratings once this version knows about them", async () => {
    const { phone, id } = await visitFromNewer();
    const kept = { dishRatings: [{ dish: "Ramen", rating: "loved" }] };
    Object.assign(inAccount(id).body, { dishes: ["Ramen"], wouldGoBack: false, ...kept });
    Object.assign(inAccount(id), { changedAt: Date.now() + 1000, seq: 99 });
    await phone.sync();
    expect(visits(phone)[0]).toMatchObject(kept);
    phone.changeVisit(id, { ...visits(phone)[0]!, score: 9, removedPhotos: [], newPhotos: [] });
    await phone.sync();
    expect(inAccount(id).body).toMatchObject({ ...kept, ...newer, score: 9 });
    // A question that is no longer asked. Its answer isn't taken for something newer and sent back.
    expect(inAccount(id).body).not.toHaveProperty("wouldGoBack");
  });

  it("go when the newer version takes them away", async () => {
    const { phone, id } = await visitFromNewer();
    const { mood: _, ...rest } = inAccount(id).body;
    Object.assign(inAccount(id), { body: rest, changedAt: Date.now() + 1000, seq: 99 });
    await phone.sync();
    change(phone, id, 9);
    await phone.sync();
    expect(inAccount(id).body).not.toHaveProperty("mood");
    expect(inAccount(id).body).toMatchObject({ tags: newer.tags });
  });

  it("don't go to the next person's account", async () => {
    const { phone, id } = await visitFromNewer();
    server.rows.clear();
    // The diary here was another person's until now. Something unknown may be a choice to share.
    phone.setAccountHere({ personId: "priya", seen: 7 });
    await phone.sync();
    expect(inAccount(id).body).toMatchObject({ score: 7, place: { name: "Test Café" } });
    expect(inAccount(id).body).not.toHaveProperty("mood");
    expect(inAccount(id).body.place).not.toHaveProperty("cuisine");
  });
});

it("brings a rating, and taking it back, to the person's other phone", async () => {
  const [one, two] = [newPhone("sam"), newPhone("sam")];
  one.saveVisit({ place: cafe, score: 7, dishes: ["Ramen", "Tea"] });
  await one.sync();
  await two.sync();
  const { id } = visits(one)[0]!;
  one.rateDish(id, "Ramen", "loved");
  expect(one.readStatus().unsent).toBe(1);
  await one.sync();
  await two.sync();
  expect(visits(two)[0]).toMatchObject({
    dishes: ["Ramen", "Tea"],
    dishRatings: [{ dish: "Ramen", rating: "loved" }],
    score: 7,
  });
  two.rateDish(id, "Ramen");
  await two.sync();
  await one.sync();
  expect(visits(one)[0]).toMatchObject({ dishes: ["Ramen", "Tea"], dishRatings: [] });
  // Said outright, because the server keeps the ratings that a change doesn't mention.
  expect(server.rows.get(`sam/${id}`)?.body).toMatchObject({ dishRatings: [] });
});

it("passes over ratings that aren't ones", async () => {
  const phone = newPhone("sam");
  phone.saveVisit({ place: cafe, score: 7, dishes: ["Ramen"] });
  await phone.sync();
  const { id } = visits(phone)[0]!;
  const row = server.rows.get(`sam/${id}`)!;
  Object.assign(row.body, { dishRatings: [{ dish: "Ramen", rating: "superb" }] });
  Object.assign(row, { changedAt: Date.now() + 1000, seq: 99 });
  await phone.sync();
  expect(visits(phone)[0]).toMatchObject({ dishes: ["Ramen"], dishRatings: [] });
});

it("takes the diary off the phone when signing out, and keeps it in the account", async () => {
  const phone = newPhone("sam");
  phone.saveVisit({ place: cafe, score: 5, photos: [phone.take("one")] });
  await phone.sync();
  const [name] = visits(phone)[0]!.photos;
  const before = diary(phone);
  await phone.signOutAndClear();
  expect(phone.readRecords()).toEqual({ places: [], visits: [], wants: [] });
  expect(phone.see("one", phone.photoUri(name!))).toBe("one is missing");
  expect(phone.accountHere()).toBeUndefined();
  const back = newPhone("sam");
  await back.sync();
  expect(diary(back)).toEqual(before);
});

const accountDeleted = () =>
  Response.json({ error: "signed_out", why: "account_deleted" }, { status: 401 });

/** A phone whose diary is in Sam's account, with a photo. */
async function savedPhone() {
  const phone = newPhone("sam");
  phone.saveVisit({ place: cafe, score: 5, photos: [phone.take("one")] });
  phone.saveWant({ name: "Test Bakery", kind: "Bakery" });
  await phone.sync();
  return phone;
}

it("erases its copy once the account says that it was deleted", async () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  const phone = await savedPhone();
  const [name] = visits(phone)[0]!.photos;
  phone.db
    .execSync(`INSERT INTO unread (id, kind, since, version) VALUES ('new', 'visit', 1, '1.0.0');
    INSERT INTO settings (name, value) VALUES ('draft', '{}')`);
  const download = phone.take("download/a copy");
  server.instead = accountDeleted;
  await phone.sync();
  expect(phone.readRecords()).toEqual({ places: [], visits: [], wants: [] });
  for (const table of ["photos", "unsent", "photo_jobs", "account_here", "unread"]) {
    expect(phone.db.getAllSync(`SELECT * FROM ${table}`)).toEqual([]);
  }
  expect(phone.db.getAllSync("SELECT * FROM settings WHERE name = 'draft'")).toEqual([]);
  expect(phone.see("the download", download)).toBe("the download is missing");
  expect(phone.see("one", phone.photoUri(name!))).toBe("one is missing");
  expect(phone.readAccount()).toBeUndefined();
  expect(alert).toHaveBeenCalledTimes(1);
});

it("tries again later when erasing goes wrong", async () => {
  jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  const phone = await savedPhone();
  server.instead = accountDeleted;
  const broken = jest.spyOn(phone.db, "withTransactionSync").mockImplementationOnce(() => {
    throw new Error("disk full");
  });
  await expect(phone.call("GET", "/me")).rejects.toThrow("disk full");
  broken.mockRestore();
  expect(phone.readAccount()).toBeDefined();
  await phone.sync();
  expect(visits(phone)).toEqual([]);
});

const text = (body: string, status: number) => () => new Response(body, { status });
it.each<[string, () => Response]>([
  ["signed out", () => Response.json({ error: "signed_out" }, { status: 401 })],
  [
    "signed out for another reason",
    () => Response.json({ error: "signed_out", why: "banned" }, { status: 401 }),
  ],
  ["a reason without the error", () => Response.json({ why: "account_deleted" }, { status: 401 })],
  ["the reason as the error", () => Response.json({ error: "account_deleted" }, { status: 401 })],
  ["the reason as a success", () => Response.json({ error: "signed_out", why: "account_deleted" })],
  [
    "the reason with a server error",
    () => Response.json({ error: "signed_out", why: "account_deleted" }, { status: 500 }),
  ],
  ["a server error", () => Response.json({ error: "server_error" }, { status: 500 })],
  ["too old", () => Response.json({ error: "too_old" }, { status: 426 })],
  ["not found", () => Response.json({ error: "not_found" }, { status: 404 })],
  ["half an answer", text('{"error":"signed_out","why":"account_del', 401)],
  ["only words", text('"account_deleted"', 401)],
  ["a web page", text("<html>account_deleted</html>", 401)],
  ["a list", text('["signed_out","account_deleted"]', 401)],
  ["nothing at all", text("", 401)],
  ["null", text("null", 401)],
])("never erases the diary because of %s", async (_, answer) => {
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  const phone = await savedPhone();
  const before = diary(phone);
  const [name] = visits(phone)[0]!.photos;
  server.instead = answer;
  await phone.sync();
  await phone.refreshAccount();
  await phone.call("POST", "/me/delete", {}).catch(() => undefined);
  expect(diary(phone)).toEqual(before);
  expect(wants(phone)).toEqual(["Test Bakery"]);
  expect(phone.see("one", phone.photoUri(name!))).toBe("one");
  expect(alert).not.toHaveBeenCalled();
});

it("keeps a diary that never belonged to the account that was deleted", async () => {
  const phone = await savedPhone();
  phone.setAccountHere({ personId: "priya", seen: 0 });
  server.instead = accountDeleted;
  await expect(phone.call("GET", "/me")).rejects.toThrow("Your account was deleted.");
  expect(phone.readAccount()).toBeUndefined();
  expect(visits(phone)).toHaveLength(1);

  const fresh = newPhone("sam");
  fresh.saveVisit({ place: cafe, score: 5 });
  await expect(fresh.call("GET", "/me")).rejects.toThrow("Your account was deleted.");
  expect(visits(fresh)).toHaveLength(1);
});

it("doesn't erase for a late answer about whoever was signed in before", async () => {
  const phone = await savedPhone();
  let arrive: (response: Response) => void = () => undefined;
  jest
    .mocked(globalThis.fetch)
    .mockImplementationOnce(() => new Promise<Response>((done) => (arrive = done)));
  const late = phone.call("GET", "/me").catch(() => undefined);
  await phone.forgetAccount();
  const profile = { id: "sam", name: "Sam", photo: null, signIns: ["apple"] };
  jest.mocked(globalThis.fetch).mockImplementation(async (address) => {
    const path = String(address);
    if (path.endsWith("/sign-in/code")) return Response.json({ code: "one-time" });
    if (path.endsWith("/sign-in")) return Response.json({ key: "key-sam-again", profile });
    throw new Error("no signal");
  });
  jest.mocked(phone.apple.signInAsync).mockResolvedValue({ identityToken: "apple" } as never);
  await phone.signIn("apple");
  arrive(accountDeleted());
  await late;
  expect(phone.readAccount()?.key).toBe("key-sam-again");
  expect(visits(phone)).toHaveLength(1);
});

it("puts nothing back on the phone when someone signs out while it is fetching", async () => {
  const old = newPhone("sam");
  old.saveVisit({ place: cafe, score: 5 });
  await old.sync();
  const phone = newPhone("sam");
  server.meanwhile = () => phone.signOutAndClear();
  await phone.sync();
  expect(visits(phone)).toEqual([]);
  expect(phone.accountHere()).toBeUndefined();
});

it("keeps the diary on the phone when the account signs it out", async () => {
  const phone = newPhone("nobody");
  phone.saveVisit({ place: cafe, score: 5 });
  await phone.sync();
  expect(phone.readAccount()).toBeUndefined();
  expect(visits(phone)).toHaveLength(1);
  expect(phone.readStatus().unsent).toBe(1);
});

it.each(["an answer", "no signal"])(
  "fetches for whoever signs in while an old round is ending with %s",
  async (ending) => {
    const other = newPhone("alex");
    other.saveVisit({ place: cafe, score: 5 });
    await other.sync();
    const phone = newPhone("sam");
    server.meanwhile = async () => {
      await phone.signOutAndClear();
      await phone.signInAs("alex");
      // The app asks as soon as someone signs in.
      void phone.sync();
      if (ending === "no signal") throw new Error(ending);
    };
    await phone.sync();
    expect(visits(phone)).toHaveLength(1);
    expect(phone.readStatus()).toMatchObject({ state: "quiet", hasReadAll: true });
  },
);

it("knows whether it is behind for want of signal, and whether it has read everything", async () => {
  const phone = newPhone("sam");
  expect(phone.readStatus().hasReadAll).toBe(false);
  server.isDown = true;
  await phone.sync();
  expect(phone.readStatus()).toMatchObject({ state: "behind", noSignal: true, hasReadAll: false });
  server.isDown = false;
  const broken = jest
    .mocked(globalThis.fetch)
    .mockImplementation(async () => Response.json({ error: "broken" }, { status: 500 }));
  await phone.sync();
  expect(phone.readStatus()).toMatchObject({ state: "behind", noSignal: false, hasReadAll: false });
  broken.mockImplementation(server.answer as typeof fetch);
  await phone.sync();
  expect(phone.readStatus()).toMatchObject({ state: "quiet", hasReadAll: true });
});

it("sends everything again when the phone moves to another account", async () => {
  const phone = newPhone("priya");
  phone.saveVisit({ place: cafe, score: 5, photos: [phone.take("one")] });
  phone.saveWant(pub);
  phone.setAccountHere({ personId: "sam", seen: 7 });
  phone.db.execSync("DELETE FROM unsent; DELETE FROM photo_jobs");
  await phone.sync();
  expect([...server.rows.keys()].every((key) => key.startsWith("priya/"))).toBe(true);
  expect(server.rows.size).toBe(2);
  expect(server.photos.size).toBe(1);
});

it("sends the photo of a visit that is logged while the phone is busy sending", async () => {
  const phone = newPhone("sam");
  phone.saveVisit({ place: cafe, score: 5 });
  server.meanwhile = () => phone.saveVisit({ place: pub, score: 6, photos: [phone.take("one")] });
  await phone.sync();
  expect(phone.isAllSaved()).toBe(false);
  await phone.sync();
  expect(phone.isAllSaved()).toBe(true);
  expect(server.photos.size).toBe(1);
});

it("changes only the photos someone touched, when another phone changed the rest", async () => {
  const [one, two] = [newPhone("sam"), newPhone("sam")];
  one.saveVisit({ place: cafe, score: 5, photos: [one.take("a"), one.take("b")] });
  await one.sync();
  await two.sync();
  const { id, photos } = visits(one)[0]!;
  // Two swaps the first photo while the visit is open on one, where the second is then removed.
  two.changeVisit(id, { score: 5, removedPhotos: [photos[0]!], newPhotos: [two.take("c")] });
  await two.sync();
  await one.sync();
  one.changeVisit(id, { score: 9, removedPhotos: [photos[1]!], newPhotos: [] });
  await one.sync();
  await two.sync();
  for (const phone of [one, two]) {
    const now = visits(phone)[0]!.photos;
    expect(now.map((name) => phone.see(name, phone.photoUri(name)))).toEqual(["c"]);
  }
});

it.each([true, false])(
  "keeps a visit deleted when another phone changes it (signal: %s)",
  async (signal) => {
    const [one, two] = [newPhone("sam"), newPhone("sam")];
    one.saveVisit({ place: cafe, score: 5 });
    await one.sync();
    await two.sync();
    const { id } = visits(one)[0]!;
    one.deleteVisit(id);
    await one.sync();
    change(two, id, 9);
    if (!signal) {
      server.isDown = true;
      await two.sync();
      server.isDown = false;
    }
    await two.sync();
    await one.sync();
    expect(visits(one)).toEqual([]);
    expect(visits(two)).toEqual([]);
    expect(two.isAllSaved()).toBe(true);
  },
);

it("keeps one place to try when two phones spell it differently", async () => {
  const [one, two] = [newPhone("sam"), newPhone("sam")];
  one.saveWant({ name: "Éclair Lab", kind: "Bakery" });
  two.saveWant({ name: "éclair lab", kind: "Bakery" });
  for (const phone of [one, two, one, two, one]) await phone.sync();
  expect(wants(one)).toHaveLength(1);
  expect(wants(two)).toEqual(wants(one));
});

it("doesn't take anything off an account when a phone first signs in", async () => {
  const old = newPhone("sam");
  old.saveWant(cafe);
  await old.sync();
  const phone = newPhone("sam");
  phone.saveWant(cafe);
  phone.removeWant(phone.readRecords().wants[0]!.placeId);
  await phone.sync();
  await old.sync();
  expect(wants(old)).toEqual(["Test Café"]);
  expect(wants(phone)).toEqual(["Test Café"]);
});

it("signs out at once, without waiting for the server", async () => {
  const phone = newPhone("sam");
  phone.saveVisit({ place: cafe, score: 5 });
  await phone.sync();
  const leaving = phone.signOutAndClear();
  expect(phone.readAccount()).toBeUndefined();
  expect(visits(phone)).toEqual([]);
  await leaving;
  expect(server.asked.at(-1)).toBe("POST /sign-out");
});

describe("lists", () => {
  const listsOf = (phone: Phone) => visits(phone).map(({ lists }) => lists);
  const wantLists = (phone: Phone) => phone.readRecords().wants.map(({ lists }) => lists);
  const put = (phone: Phone, listId: string, isIn: boolean) =>
    phone.putWantInList(phone.readRecords().wants[0]!.placeId, listId, isIn);

  it("sends which lists things are in, and brings them back on a new phone", async () => {
    const phone = newPhone("sam");
    server.isDown = true;
    phone.saveVisit({ place: cafe, score: 5, lists: ["us", "lisbon"] });
    phone.saveWant({ ...pub, lists: ["us"] });
    await phone.sync();
    expect(phone.readStatus().unsent).toBe(2);
    server.isDown = false;
    await phone.sync();
    expect([...server.rows.values()].map(({ body }) => body.lists)).toEqual([
      ["us", "lisbon"],
      ["us"],
    ]);
    const fresh = newPhone("sam");
    await fresh.sync();
    expect(listsOf(fresh)).toEqual([["us", "lisbon"]]);
    expect(wantLists(fresh)).toEqual([["us"]]);
  });

  it("passes on what was ticked and unticked, for a place to try as well", async () => {
    const [one, two] = [newPhone("sam"), newPhone("sam")];
    one.saveVisit({ place: cafe, score: 5, lists: ["us"] });
    one.saveWant({ ...pub, note: "Pies", lists: ["us"] });
    await one.sync();
    await two.sync();
    const edit = { score: 5, removedPhotos: [], newPhotos: [] };
    two.changeVisit(visits(two)[0]!.id, { ...edit, addedLists: ["lisbon"], removedLists: ["us"] });
    // Later than the change before, even on a phone with a slow clock.
    jest.spyOn(Date, "now").mockReturnValue(1000);
    put(two, "us", false);
    await two.sync();
    await one.sync();
    expect(listsOf(one)).toEqual([["lisbon"]]);
    expect(wantLists(one)).toEqual([[]]);
    expect(one.readRecords().wants[0]!.note).toBe("Pies");
    expect([...server.rows.values()].map(({ body }) => body.lists)).toEqual([["lisbon"], []]);
  });

  it("shares a note until any phone stops it", async () => {
    const [one, two] = [newPhone("sam"), newPhone("sam")];
    one.saveVisit({ place: cafe, score: 5, note: "Quiet", noteShared: true, lists: ["us"] });
    await one.sync();
    await two.sync();
    expect(visits(two)[0]).toMatchObject({ note: "Quiet", noteShared: true });
    const { id } = visits(one)[0]!;
    const edit = { score: 5, note: "Quiet", removedPhotos: [], newPhotos: [] };
    two.changeVisit(id, { ...edit, noteShared: false });
    await two.sync();
    await one.sync();
    // Its form was open meanwhile, and nobody touched the switch.
    one.changeVisit(id, { ...edit, score: 9 });
    await one.sync();
    expect([...server.rows.values()][0]!.body.noteShared).toBeUndefined();
  });

  it("doesn't put a visit back in a list that another phone took it out of", async () => {
    const [one, two] = [newPhone("sam"), newPhone("sam")];
    one.saveVisit({ place: cafe, score: 5, lists: ["us"] });
    await one.sync();
    await two.sync();
    const { id } = visits(one)[0]!;
    // The visit is open on one, with "us" still ticked, while two unticks it.
    const edit = { score: 5, removedPhotos: [], newPhotos: [] };
    two.changeVisit(id, { ...edit, removedLists: ["us"] });
    await two.sync();
    await one.sync();
    one.changeVisit(id, { ...edit, score: 9, addedLists: [], removedLists: [] });
    await one.sync();
    await two.sync();
    expect(visits(two)).toMatchObject([{ score: 9, lists: [] }]);
  });

  it("reads what a phone from before lists saved, as being in none", async () => {
    const old = newPhone("sam");
    old.saveVisit({ place: cafe, score: 5, lists: ["us"] });
    old.saveWant({ ...pub, lists: ["us"] });
    await old.sync();
    for (const { body } of server.rows.values()) delete body.lists;
    const phone = newPhone("sam");
    await phone.sync();
    expect(visits(phone)).toMatchObject([{ score: 5, lists: [] }]);
    expect(phone.readRecords().wants).toMatchObject([{ lists: [] }]);
  });

  it("gets the lists that it passed over before it knew about them", async () => {
    const [one, two] = [newPhone("sam"), newPhone("sam")];
    one.saveVisit({ place: cafe, score: 5, lists: ["us"], photos: [one.take("one")] });
    one.saveWant({ ...pub, lists: ["us"] });
    await one.sync();
    await two.sync();
    // As the version before left it, then as the last database step makes it.
    two.db.execSync("UPDATE visits SET lists = '[]'; UPDATE wants SET lists = '[]';");
    two.saveVisit({ place: { name: "Test Deli", kind: "Takeaway" }, score: 4 });
    two.db.execSync("UPDATE account_here SET seen = 0");
    await two.sync();
    await one.sync();
    expect(diary(two)).toEqual(diary(one));
    expect(diary(two)).toHaveLength(2);
    expect(visits(two).find(({ score }) => score === 5)!.lists).toEqual(["us"]);
    expect(wantLists(two)).toEqual([["us"]]);
    const [name] = visits(two).flatMap(({ photos }) => photos);
    expect(two.see(name!, two.photoUri(name!))).toBe("one");
    expect(two.isAllSaved()).toBe(true);
  });

  it("keeps a visit's lists when its place is already here under another ID", async () => {
    const [one, two] = [newPhone("sam"), newPhone("sam")];
    one.saveVisit({ place: cafe, score: 5, lists: ["us"] });
    two.saveVisit({ place: cafe, score: 7, lists: ["lisbon"] });
    for (const phone of [one, two, one]) await phone.sync();
    for (const phone of [one, two]) {
      expect(phone.readRecords().places).toHaveLength(1);
      expect(listsOf(phone).sort()).toEqual([["lisbon"], ["us"]]);
    }
  });

  it("shares nothing of the last person's for the next one on the same phone", async () => {
    const phone = newPhone("priya");
    phone.saveVisit({ place: cafe, score: 5, note: "Quiet", noteShared: true, lists: ["us"] });
    phone.saveWant({ ...pub, lists: ["us"] });
    phone.setAccountHere({ personId: "sam", seen: 7 });
    await phone.sync();
    expect([...server.rows.values()].map(({ body }) => body.lists)).toEqual([[], []]);
    expect([...server.rows.values()].filter(({ body }) => body.noteShared)).toEqual([]);
  });
});
