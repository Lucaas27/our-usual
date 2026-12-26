import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import * as Apple from "expo-apple-authentication";
import { renderRouter } from "expo-router/testing-library";
import { openBrowserAsync } from "expo-web-browser";
import { ActionSheetIOS, Alert, Linking } from "react-native";
import { signIn } from "../src/account";
import { readListContent, readLists, refreshListContent, refreshLists } from "../src/lists";
import { serverAddress } from "../src/server";
import { signOutAndClear } from "../src/sync";

jest.mock("expo-crypto", () => jest.requireActual("node:crypto"));

const done = () => new Response(null, { status: 204 });
const member = (id: string, name: string) => ({ id, name, photo: null, joined: true });
const [alex, sam, mina] = [member("alex", "Alex"), member("sam", "Sam"), member("mina", "Mina")];
const listOf = (id: string, name: string, ownerId: string, people = [alex, sam, mina]) => ({
  id,
  name,
  audience: "people",
  ownerId,
  news: 0,
  people,
});
const comment = (id: string, personId: string, words: string) => ({ id, personId, words, at: 6 });
const entry = (personId: string, id: string, name: string, more: object = {}) => ({
  id,
  personId,
  kind: "visit",
  addedAt: 5,
  body: {
    place: { name, kind: "Coffee", overtureId: name },
    visitedOn: "2026-12-01",
    score: 8,
    dishes: [],
    photos: [],
  },
  comments: [] as ReturnType<typeof comment>[],
  reactions: [],
  ...more,
});

let answers: Record<string, () => Response>;
let asked: { method: string; path: string; body: unknown }[];
let lists: ReturnType<typeof listOf>[];
let entries: ReturnType<typeof entry>[];
let isSentTwice: boolean;

beforeEach(async () => {
  asked = [];
  isSentTwice = false;
  lists = [listOf("us", "Us", "alex"), listOf("theirs", "Sam’s own", "sam")];
  entries = [
    entry("mina", "m1", "Corner", {
      comments: [comment("c1", "sam", "Something unkind"), comment("c2", "alex", "Hello")],
    }),
    entry("sam", "s1", "Corner"),
  ];
  answers = {
    "POST /sign-in/code": () => Response.json({ code: "one-time" }),
    "POST /sign-in": () =>
      Response.json({
        key: "secret-key",
        profile: { id: "alex", name: "Alex", photo: null, signIns: ["apple"] },
      }),
    "POST /sign-out": done,
    "GET /lists": () => Response.json({ lists, invitations: [] }),
    "GET /lists/us/entries": () => Response.json({ entries, more: false, asOf: 900 }),
    "GET /lists/theirs/entries": () =>
      Response.json({ entries: [entry("sam", "s2", "Harbour")], more: false, asOf: 900 }),
    "PUT /lists/us/seen": done,
    "PUT /lists/theirs/seen": done,
    "GET /public/people/sam": () => Response.json({ error: "no_person" }, { status: 404 }),
    "GET /blocks": () => Response.json({ people: [] }),
    "PUT /blocks/sam": () => {
      lists = [listOf("us", "Us", "alex", [alex, mina])];
      answers["GET /lists/theirs/entries"] = () =>
        Response.json({ error: "no_list" }, { status: 404 });
      entries = [entry("mina", "m1", "Corner", { comments: [comment("c2", "alex", "Hello")] })];
      return done();
    },
  };
  jest.spyOn(globalThis, "fetch").mockImplementation(async (address, options) => {
    const path = String(address).replace(/^https:\/\/[^/]+/, "");
    const method = options?.method ?? "GET";
    const body = typeof options?.body === "string" ? JSON.parse(options.body) : undefined;
    asked.push({ method, path, body });
    const answer = path.startsWith("/reports/") ? reported : answers[`${method} ${path}`];
    if (!answer) throw new Error("no signal");
    return answer();
  });
  jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  jest.spyOn(ActionSheetIOS, "showActionSheetWithOptions").mockImplementation(() => undefined);
  jest.mocked(Apple.signInAsync).mockResolvedValue({ identityToken: "token" } as never);
  await act(async () => void (await signIn("apple")));
  await act(refreshLists);
});
afterEach(async () => {
  await act(signOutAndClear);
  jest.restoreAllMocks();
});

/** Fails the first time if `isSentTwice`, as when the signal goes. */
const reported = () => {
  if (isSentTwice && reports().length === 1) throw new Error("no signal");
  entries[0]!.comments = entries[0]!.comments.filter(({ id }) => id !== "c1");
  return done();
};
const reports = () => asked.filter(({ path }) => path.startsWith("/reports/"));
const open = (initialUrl: string) => renderRouter("./src/app", { initialUrl });
const press = async (name: string | RegExp) =>
  fireEvent.press(await screen.findByRole("button", { name }));
const choose = async (text: string) => {
  const [sheet, then] = jest.mocked(ActionSheetIOS.showActionSheetWithOptions).mock.lastCall!;
  const index = sheet.options.indexOf(text);
  expect(index).toBeGreaterThanOrEqual(0);
  await act(async () => then(index));
};

it("reports a comment, sends it once however often it's tried, and hides it", async () => {
  isSentTwice = true;
  await open("/list/us/place/place%3ACorner");
  await press(/^2 comments on/);
  await press("More about Sam’s comment, Something unkind");
  await choose("Report this comment");
  expect(screen.getByRole("header", { name: "Report Sam’s comment" })).toBeOnTheScreen();
  expect(screen.getByRole("button", { name: "Send report" })).toBeDisabled();
  expect(
    screen.getByText(/^We look at every report within 3 to 5 business days\./),
  ).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole("link", { name: "Read the Terms and Conditions" }));
  expect(openBrowserAsync).toHaveBeenCalledWith(`${serverAddress}/terms`, expect.anything());
  await fireEvent.press(screen.getByRole("radio", { name: "Unkind or bullying" }));
  await press("Send report");
  expect(await screen.findByText(/There’s no connection/)).toBeOnTheScreen();
  await press("Send report");
  expect(
    await screen.findByText(/^We’ll look at it within 3 to 5 business days\. We may remove it/),
  ).toBeOnTheScreen();
  const [first, second] = reports();
  expect(second).toEqual(first);
  expect(first?.body).toEqual({
    reason: "unkind",
    personId: "sam",
    listId: "us",
    entryId: "m1",
    commentId: "c1",
  });
  await press("Done");
  await waitFor(() => expect(screen.queryByText("Something unkind")).toBeNull());
  expect(screen.getByText("Hello")).toBeOnTheScreen();
  expect(asked.some(({ path }) => path.startsWith("/blocks"))).toBe(false);
});

it("reports a visit and blocks its author, who leaves the phone", async () => {
  await act(() => refreshListContent("us"));
  await open("/list/us/place/place%3ACorner");
  await press(/^More about Sam’s visit/);
  await choose("Report this visit");
  await fireEvent.press(screen.getByRole("radio", { name: "Something else" }));
  await fireEvent(screen.getByRole("switch", { name: "Block Sam too" }), "valueChange", true);
  await press("Send report");
  expect(await screen.findByText(/You and Sam won’t see each other again/)).toBeOnTheScreen();
  expect(reports()[0]?.body).toEqual({
    reason: "other",
    personId: "sam",
    listId: "us",
    entryId: "s1",
  });
  await press("Done");
  await waitFor(() => expect(screen.queryByLabelText(/^Sam,/)).toBeNull());
  expect(readLists().lists.map(({ id }) => id)).toEqual(["us"]);
});

it("goes back when the whole list was theirs", async () => {
  await open("/list/theirs/place/place%3AHarbour");
  await press(/^More about Sam’s visit/);
  await choose("Report this visit");
  await fireEvent.press(screen.getByRole("radio", { name: "Spam or made up" }));
  await fireEvent(screen.getByRole("switch", { name: "Block Sam too" }), "valueChange", true);
  await press("Send report");
  await press("Done");
  await waitFor(() => expect(screen).not.toHavePathname("/list/theirs/place/place:Harbour"));
  expect(readListContent("theirs")).toBeUndefined();
});

it("blocks someone from their profile, once they agree, even without signal afterwards", async () => {
  await act(() => refreshListContent("us"));
  await open("/person/sam");
  await press("Report or block Sam");
  await choose("Block Sam");
  const [title, text, buttons] = jest.mocked(Alert.alert).mock.lastCall!;
  expect(title).toBe("Block Sam?");
  expect(text).toMatch(/Sam leaves your lists, and you leave Sam’s/);
  expect(asked.some(({ method, path }) => method === "PUT" && path === "/blocks/sam")).toBe(false);
  delete answers["GET /lists"];
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  await act(async () => buttons?.at(-1)?.onPress?.());
  await waitFor(() => expect(screen).not.toHavePathname("/person/sam"));
  expect(readLists().lists).toMatchObject([{ id: "us", people: [{ id: "alex" }, { id: "mina" }] }]);
  const kept = readListContent("us")?.entries;
  expect(kept?.map(({ id }) => id)).toEqual(["m1"]);
  expect(kept?.[0]?.comments.map(({ id }) => id)).toEqual(["c2"]);
});

it("says so when blocking didn't work, and changes nothing", async () => {
  delete answers["PUT /blocks/sam"];
  await open("/person/sam");
  await press("Report or block Sam");
  await choose("Block Sam");
  await act(async () => jest.mocked(Alert.alert).mock.lastCall![2]?.at(-1)?.onPress?.());
  expect(await screen.findByRole("alert")).toHaveTextContent(/no connection/);
  expect(screen).toHavePathname("/person/sam");
  expect(readLists().lists).toHaveLength(2);
});

it("lists blocked people in Settings, and unblocks them", async () => {
  answers["GET /blocks"] = () => Response.json({ people: [{ id: "sam", name: "Sam" }] });
  answers["DELETE /blocks/sam"] = done;
  await open("/settings");
  expect(await screen.findByText("1")).toBeOnTheScreen();
  await press(/^Blocked people/);
  expect(screen).toHavePathname("/blocked");
  await press("Unblock Sam");
  expect(await screen.findByText(/^You haven’t blocked anyone/)).toBeOnTheScreen();
  expect(asked.filter(({ method }) => method === "DELETE")).toMatchObject([
    { path: "/blocks/sam" },
  ]);
});

it("says when blocked people can't be shown, and tries again", async () => {
  delete answers["GET /blocks"];
  await open("/blocked");
  expect(await screen.findByRole("alert")).toHaveTextContent(/no connection/);
  answers["GET /blocks"] = () => Response.json({ people: [] });
  await press("Try again");
  expect(await screen.findByText(/^You haven’t blocked anyone/)).toBeOnTheScreen();
});

it("puts a child in danger first, sends what someone adds, and says where to get help", async () => {
  await act(() => refreshListContent("us"));
  await open("/list/us/place/place%3ACorner");
  await press(/^More about Sam’s visit/);
  await choose("Report this visit");
  const child = screen.getAllByRole("radio")[0]!;
  expect(child).toHaveAccessibleName("A child may be in danger");
  await fireEvent.press(child);
  await fireEvent.changeText(
    screen.getByLabelText("Something else to tell us?"),
    " He asked where I live ",
  );
  await press("Send report");
  expect(await screen.findByRole("header", { name: "Thank you" })).toBeOnTheScreen();
  expect(screen.getByText(/we look at reports like this first/)).toBeOnTheScreen();
  expect(reports()[0]?.body).toEqual({
    reason: "child_in_danger",
    details: "He asked where I live",
    personId: "sam",
    listId: "us",
    entryId: "s1",
  });
  const openUrl = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
  for (const number of ["999", "0800 1111", "116 123"]) {
    await fireEvent.press(screen.getByRole("link", { name: `Call ${number}` }));
    expect(openUrl).toHaveBeenLastCalledWith(`tel:${number.replace(" ", "")}`);
  }
  await fireEvent.press(screen.getByRole("link", { name: "beateatingdisorders.org.uk" }));
  expect(openBrowserAsync).toHaveBeenCalledWith(
    "https://www.beateatingdisorders.org.uk",
    expect.anything(),
  );
});

it("reports the name of someone else’s list, and leaves it when its owner is blocked", async () => {
  await open("/share/theirs");
  await press("Report this list’s name");
  expect(screen.getByRole("header", { name: "Report “Sam’s own”" })).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole("radio", { name: "Unkind or bullying" }));
  await fireEvent(screen.getByRole("switch", { name: "Block Sam too" }), "valueChange", true);
  await press("Send report");
  await press("Done");
  expect(reports()[0]?.body).toEqual({ reason: "unkind", personId: "sam", listId: "theirs" });
  await waitFor(() => expect(screen).not.toHavePathname("/share/theirs"));
  expect(readLists().lists.map(({ id }) => id)).toEqual(["us"]);
});

it("reports a place to try", async () => {
  entries = [{ ...entry("sam", "w1", "Rude Place"), kind: "want" }];
  await act(() => refreshListContent("us"));
  await open("/list/us/place/place%3ARude%20Place");
  await press(/^More about Sam’s wish to go/);
  await choose("Report this place to try");
  await fireEvent.press(screen.getByRole("radio", { name: "Something else" }));
  await press("Send report");
  await screen.findByRole("header", { name: "Thank you" });
  expect(reports()[0]?.body).toEqual({
    reason: "other",
    personId: "sam",
    listId: "us",
    entryId: "w1",
  });
});

it("reports the name of a public list", async () => {
  answers["GET /public/lists/open"] = () =>
    Response.json({
      name: "Open",
      ownerId: "sam",
      people: [sam],
      entries: [],
      guests: [],
      more: false,
      asOf: 900,
    });
  await open("/public/open");
  await press("More about this list");
  await choose("Report this list’s name");
  await fireEvent.press(screen.getByRole("radio", { name: "Sexual or violent" }));
  await press("Send report");
  await press("Done");
  expect(reports()[0]?.body).toEqual({
    reason: "sexual_or_violent",
    personId: "sam",
    listId: "open",
  });
  expect(screen).toHavePathname("/public/open");
});
