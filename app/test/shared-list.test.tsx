import { act, fireEvent, screen, waitFor, within } from "@testing-library/react-native";
import * as Apple from "expo-apple-authentication";
import { router } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import { ActionSheetIOS, Alert, AppState, Dimensions, FlatList } from "react-native";
import { signIn } from "../src/account";
import { db } from "../src/db";
import { refreshListContent, refreshLists } from "../src/lists";
import { reloadPlaces, saveVisit, today } from "../src/places";
import { signOutAndClear } from "../src/sync";

jest.mock("expo-crypto", () => jest.requireActual("node:crypto"));

/** A stand-in for our server. Each answer is worked out when it is asked for. */
let answers: Record<string, () => Response | Promise<Response>>;
let asked: { method: string; path: string; body: unknown }[];
let entries: ReturnType<typeof entry>[];
let list: ReturnType<typeof listOf>;

const done = () => new Response(null, { status: 204 });
const seconds = () => Math.floor(Date.now() / 1000);
const names: Record<string, string> = {
  alex: "Alex",
  sam: "Sam",
  mina: "Mina",
  priya: "Priya",
  tom: "Tom",
};
const listOf = (ids: string[], more: object = {}) => ({
  id: "us",
  name: "Us",
  audience: "people",
  ownerId: "alex",
  news: 0,
  people: ids.map((id) => ({ id, name: names[id], photo: null as string | null, joined: true })),
  ...more,
});
type Talk = {
  comments?: { id: string; personId: string; words: string; at: number }[];
  reactions?: { personId: string; reaction: string; at: number }[];
  addedAt?: number;
};
const entry = (
  personId: string,
  id: string,
  name: string,
  visit: object | undefined,
  talk: Talk = {},
) => ({
  id,
  personId,
  addedAt: 5,
  kind: visit ? "visit" : "want",
  body: {
    place: {
      name,
      kind: "Restaurant",
      overtureId: `id ${name}`,
      address: "1 Test Street",
    } as object,
    ...(visit && { visitedOn: "2026-12-01", score: 8, dishes: [], photos: [], ...visit }),
  },
  comments: [] as NonNullable<Talk["comments"]>,
  reactions: [] as NonNullable<Talk["reactions"]>,
  ...talk,
});

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const press = async (name: string | RegExp) =>
  fireEvent.press(await screen.findByRole("button", { name }));
/** The place at the top of a list has a row there too. */
const openRow = async (name: RegExp) =>
  fireEvent.press((await screen.findAllByRole("button", { name })).at(-1)!);
const open = async (initialUrl = "/list/us") => {
  // Another part of the app has these screens.
  const overrides = { "share/[id]": () => null, lists: () => null };
  await renderRouter({ appDir: "./src/app", overrides }, { initialUrl });
};
const placeUrl = (name: string) => `/list/us/place/${encodeURIComponent(`place:id ${name}`)}`;
const changes = () =>
  asked.filter(({ method, path }) => method !== "GET" && path.startsWith("/lists"));
const seen = () => changes().filter(({ path }) => path.endsWith("/seen"));

beforeEach(async () => {
  db.execSync("DELETE FROM visits; DELETE FROM wants; DELETE FROM places; DELETE FROM unsent;");
  reloadPlaces();
  asked = [];
  entries = [];
  list = listOf(["alex", "sam"]);
  answers = {
    "POST /sign-in/code": () => Response.json({ code: "one-time" }),
    "POST /sign-in": () =>
      Response.json({
        key: "secret-key",
        profile: { id: "alex", name: "Alex", photo: null, signIns: ["apple"] },
      }),
    "POST /sign-out": done,
    "GET /lists": () => Response.json({ lists: [list], invitations: [] }),
    "GET /lists/us/entries": () => Response.json({ entries, more: false, asOf: 900 }),
    "PUT /lists/us/seen": () => {
      list = { ...list, news: 0 };
      return done();
    },
  };
  jest.spyOn(globalThis, "fetch").mockImplementation(async (address, options) => {
    const path = String(address).replace(/^https:\/\/[^/]+/, "");
    const method = options?.method ?? "GET";
    const body = typeof options?.body === "string" ? JSON.parse(options.body) : undefined;
    asked.push({ method, path, body });
    const answer = answers[`${method} ${path}`];
    if (!answer) throw new Error("no signal");
    return answer();
  });
  jest.mocked(Apple.signInAsync).mockResolvedValue({ identityToken: "token" } as never);
  await act(async () => void (await signIn("apple")));
});
afterEach(async () => {
  await act(signOutAndClear);
  jest.restoreAllMocks();
});

const noSignal = () => {
  for (const path of ["GET /lists", "GET /lists/us/entries"]) delete answers[path];
};

describe("the list", () => {
  it("shows one row for a place two people logged, with whose score each is in words only", async () => {
    entries = [
      entry("alex", "a1", "Tile Street", { score: 8.7 }),
      entry(
        "sam",
        "s1",
        "Tile Street",
        { score: 9.1 },
        {
          comments: [{ id: "c", personId: "alex", words: "Yes", at: 6 }],
        },
      ),
      entry("sam", "s2", "Noodle Arch", { score: 8 }, { addedAt: seconds() }),
    ];
    await open();
    expect(await screen.findByText("Sam just reviewed it")).toBeOnTheScreen();
    expect(
      button(
        /^Tile Street, Restaurant, 1 Dec.*, 1 comment, Your score, 8\.7 out of 10, Sam’s score, 9\.1 out of 10$/,
      ),
    ).toBeOnTheScreen();
    expect(screen.getAllByText("Tile Street")).toHaveLength(1);
    expect(screen.getByRole("tab", { name: "Been" })).toHaveAccessibilityValue({
      text: "2 places",
    });
    // The owner turned these labels down.
    expect(screen.queryByText(/^(You|Average|Avg)$/i)).toBeNull();
  });

  it("shows the average of a group, with an icon for its badge", async () => {
    list = listOf(["alex", "mina", "priya", "sam", "tom"]);
    const scores = { alex: 9.4, mina: 9, priya: 8.5, sam: 8, tom: 6.6 };
    entries = Object.entries(scores).map(([id, score]) => entry(id, id, "Noodle Arch", { score }));
    await open();
    // On the cover, and in its own row.
    expect(await screen.findAllByLabelText("Average of 5 people, 8.3 out of 10")).toHaveLength(2);
    expect(screen.getAllByLabelText("Your score, 9.4 out of 10")).toHaveLength(2);
    expect(screen.getAllByTestId("group-badge", { includeHiddenElements: true })).toHaveLength(2);
    expect(screen.queryByText(/average/i)).toBeNull();
    expect(button(/^Edit list, Mina, Priya, Sam, Tom and you$/)).toBeOnTheScreen();
    expect(screen.getByText("+3", { includeHiddenElements: true })).toBeTruthy();
  });

  it("lets only its owner edit it, and shows everyone who is in it", async () => {
    list = listOf(["alex", "sam"], { ownerId: "sam" });
    await open();
    await press("People, Sam and you");
    expect(screen).toHavePathname("/share/us");
  });

  it("opens a visit's photos whole, one at a time, and all the place's from the top", async () => {
    entries = [
      entry("sam", "s1", "Noodle Arch", { score: 9, photos: ["one.jpg", "two.jpg"] }),
      entry("alex", "a1", "Noodle Arch", { score: 7, photos: ["three.jpg"] }),
    ];
    await open(placeUrl("Noodle Arch"));
    await fireEvent.press(await screen.findByLabelText("Photo 2 from Sam’s visit"));
    expect(screen.getByText("2 of 2")).toBeOnTheScreen();
    expect(screen.getByText("Sam, 1 December")).toBeOnTheScreen();
    await press("Close");
    expect(screen.queryByText("2 of 2")).toBeNull();

    await fireEvent.press(screen.getByLabelText("Photos of Noodle Arch"));
    expect(screen.getByText("1 of 3")).toBeOnTheScreen();
    const { width } = Dimensions.get("window");
    await fireEvent.scroll(screen.getByTestId("photos"), {
      nativeEvent: { contentOffset: { x: width * 2, y: 0 } },
    });
    expect(screen.getByText("3 of 3")).toBeOnTheScreen();
    expect(screen.getByText("You, 1 December")).toBeOnTheScreen();
  });

  it("logs another visit to a place you have reviewed", async () => {
    entries = [entry("alex", "a1", "Noodle Arch", {})];
    await open(placeUrl("Noodle Arch"));
    await press("Log a visit");
    expect(screen).toHavePathname("/log");
    expect(screen).toHaveSearchParams({ listId: "us", from: "alex", entry: "a1" });
    // It starts with the place chosen, and is ticked for this list.
    expect(screen.getByText("What I had")).toBeOnTheScreen();
    expect(screen.getByRole("checkbox", { name: /^Us/ })).toBeChecked();
  });

  it("starts your own visit from someone else's", async () => {
    entries = [
      entry("alex", "a1", "Noodle Arch", {}, { addedAt: 9 }),
      entry("sam", "s1", "Copper Loaf", {}),
    ];
    await open();
    await press("I’ve been too, Copper Loaf");
    expect(screen).toHavePathname("/log");
    expect(screen).toHaveSearchParams({ listId: "us", from: "sam", entry: "s1" });
  });

  it("adds to this list from either tab, and opens who is in it", async () => {
    entries = [entry("sam", "w1", "Copper Loaf", undefined)];
    await open();
    await press("Add to Us");
    expect(screen).toHavePathname("/log");
    expect(screen).toHaveSearchParams({ listId: "us" });
    await act(() => router.back());
    await fireEvent.press(screen.getByRole("tab", { name: "Want to try" }));
    expect(screen.getByRole("tab", { name: "Want to try" })).toBeSelected();
    expect(button("Copper Loaf, Restaurant, Sam wants to try it")).toBeOnTheScreen();
    await press("Add to Us");
    expect(screen).toHavePathname("/want");
    expect(screen).toHaveSearchParams({ listId: "us" });
    await act(() => router.back());
    await press(/^Edit list/);
    expect(screen).toHavePathname("/share/us");
  });

  it("says what's new, marks it as seen once shown, and keeps saying it while open", async () => {
    list = { ...list, news: 2 };
    entries = [
      entry(
        "sam",
        "s1",
        "Noodle Arch",
        {},
        {
          addedAt: 50,
          comments: [{ id: "c", personId: "sam", words: "Go!", at: 60 }],
        },
      ),
    ];
    let answer: () => void = () => undefined;
    answers["GET /lists/us/entries"] = () =>
      new Promise((resolve) => {
        answer = () => resolve(Response.json({ entries, more: false, asOf: 900 }));
      });
    await open();
    await waitFor(() => expect(asked.at(-1)?.path).toBe("/lists/us/entries"));
    expect(screen.getByLabelText("Opening the list")).toBeOnTheScreen();
    expect(seen()).toEqual([]);
    await act(async () => answer());
    expect(await screen.findByText("2 new from Sam")).toBeOnTheScreen();
    expect(screen.getByText("A review and a comment")).toBeOnTheScreen();
    await waitFor(() => expect(seen().map(({ body }) => body)).toEqual([{ at: 900 }]));
    await waitFor(() => expect(asked.at(-1)?.path).toBe("/lists"));
    expect(screen.getByText("2 new from Sam")).toBeOnTheScreen();
  });

  it("doesn't mark as seen what arrives while another screen covers it", async () => {
    let answer: () => void = () => undefined;
    answers["GET /lists/us/entries"] = () =>
      new Promise((resolve) => {
        answer = () => resolve(Response.json({ entries, more: false, asOf: 900 }));
      });
    await open();
    await waitFor(() => expect(asked.at(-1)?.path).toBe("/lists/us/entries"));
    await press("Add to Us");
    expect(screen).toHavePathname("/log");
    await act(async () => answer());
    expect(seen()).toEqual([]);
    await act(() => router.back());
    await waitFor(() => expect(asked.at(-1)?.path).toBe("/lists/us/entries"));
    await act(async () => answer());
    await waitFor(() => expect(seen()).toHaveLength(1));
  });

  it("keeps the last answer without signal, says so, and tries again", async () => {
    entries = [entry("sam", "s1", "Noodle Arch", {})];
    await act(refreshLists);
    await act(() => refreshListContent("us"));
    noSignal();
    await open();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /There’s no connection.*This is the list from 1 January 1970\.$/,
    );
    expect(screen.getAllByText("Noodle Arch")).toHaveLength(2);
    expect(seen()).toEqual([]);
    answers["GET /lists"] = () => Response.json({ lists: [list], invitations: [] });
    answers["GET /lists/us/entries"] = () => Response.json({ entries, more: false, asOf: 901 });
    await press("Try again");
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    expect(seen()).toHaveLength(1);
  });

  it("says when there's no signal and nothing kept", async () => {
    noSignal();
    await open();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "There’s no connection. Try again when you have signal.",
    );
    expect(screen.queryByText("Nothing here yet")).toBeNull();
    expect(screen.queryByLabelText("Opening the list")).toBeNull();
  });

  it("says when the list is gone, and goes back", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    answers["GET /lists"] = () => Response.json({ lists: [], invitations: [] });
    await open("/");
    await act(() => router.push("/list/us"));
    await waitFor(() => expect(screen).toHavePathname("/"));
    expect(alert).toHaveBeenCalledTimes(1);
    expect(alert.mock.calls[0]?.[0]).toBe("You can’t open this list any more");
    // Nothing more was asked about a list this person may not see.
    expect(asked.some(({ path }) => path === "/lists/us/entries")).toBe(false);
  });

  it("goes back from a place to say once that the list is gone", async () => {
    const listen = jest.spyOn(AppState, "addEventListener");
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    entries = [entry("sam", "s1", "Noodle Arch", {})];
    await open("/");
    await act(() => router.push("/list/us"));
    await openRow(/^Noodle Arch/);
    await screen.findByRole("button", { name: /^Sam, / });
    answers["GET /lists"] = () => Response.json({ lists: [], invitations: [] });
    const [, back] = listen.mock.calls.filter((call) => call[0] === "change").at(-1)!;
    await act(async () => back("active"));
    await waitFor(() => expect(screen).toHavePathname("/"));
    expect(alert).toHaveBeenCalledTimes(1);
  });

  it("invites you to start an empty list", async () => {
    await open();
    expect(await screen.findByText("Nothing here yet")).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("tab", { name: "Want to try" }));
    expect(screen.getByText("Where do you want to go next?")).toBeOnTheScreen();
  });

  it("asks again once a visit logged here has been sent", async () => {
    await open();
    await screen.findByText("Nothing here yet");
    await act(async () => saveVisit({ place: { name: "Test Café", kind: "Coffee" }, score: 7 }));
    const before = asked.length;
    db.execSync("DELETE FROM unsent");
    entries = [entry("alex", "a1", "Test Café", {})];
    await act(async () => reloadPlaces());
    expect(await screen.findAllByText("Test Café")).toHaveLength(2);
    expect(asked.slice(before).map(({ path }) => path)).toContain("/lists/us/entries");
  });

  it("draws only what's near the screen of a long list", async () => {
    entries = Array.from({ length: 150 }, (_, index) =>
      entry("sam", `s${index}`, `Test Place ${index}`, {}),
    );
    await open();
    await screen.findByRole("tab", { name: "Been", value: { text: "150 places" } });
    const rows = screen.getAllByRole("button", { name: /^Test Place/ });
    expect(rows.length).toBeGreaterThan(5);
    expect(rows.length).toBeLessThan(40);
  });

  it("puts a drawing where a photo can't be fetched, and sends the key only for others' photos", async () => {
    entries = [
      entry("sam", "s1", "Noodle Arch", { photos: ["one.jpg", "two.jpg"] }),
      entry("sam", "s2", "Copper Loaf", {}, { addedAt: 99 }),
    ];
    await open();
    const row = within(await screen.findByRole("button", { name: /^Noodle Arch/ }));
    const photo = () => row.queryByTestId("shared-photo", { includeHiddenElements: true });
    expect(photo()?.props.source).toMatchObject({
      uri: expect.stringMatching(/\/lists\/us\/people\/sam\/visits\/s1\/photos\/one\.jpg$/),
      headers: { Authorization: "Bearer secret-key" },
    });
    await fireEvent(photo()!, "error", { nativeEvent: { error: "404" } });
    expect(photo()?.props.source.uri).toMatch(/two\.jpg$/);
    await fireEvent(photo()!, "error", { nativeEvent: { error: "404" } });
    expect(photo()).toBeNull();
  });

  it("shows the letter of someone whose photo can't be fetched", async () => {
    list.people[1]!.photo = "v1";
    await open();
    await screen.findByText("Nothing here yet");
    const face = screen.getByTestId("member-photo", { includeHiddenElements: true });
    expect(face.props.source.uri).toMatch(/\/people\/sam\/photo\?v=v1$/);
    await fireEvent(face, "error", { nativeEvent: { error: "404" } });
    expect(screen.queryByTestId("member-photo", { includeHiddenElements: true })).toBeNull();
    expect(screen.getByText("S", { includeHiddenElements: true })).toBeTruthy();
  });
});

describe("a place in the list", () => {
  const sam = "/lists/us/people/sam/entries/s1";

  it("opens from its row, whatever is in its name", async () => {
    const name = "Café 100%/Test & Sons?";
    entries = [
      {
        ...entry("sam", "s1", name, {}),
        body: { ...entry("sam", "s1", name, {}).body, place: { name, kind: "Coffee" } },
      },
    ];
    await open();
    await openRow(new RegExp("^Café 100%/Test & Sons\\?"));
    expect(await screen.findByRole("button", { name: /^Sam, / })).toBeOnTheScreen();
  });

  it("shows each visit with its dishes, date and whether they'd go back", async () => {
    entries = [
      entry("alex", "a1", "Noodle Arch", { visitedOn: today(), score: 9.4, dishes: ["Ramen"] }),
      entry("sam", "s1", "Noodle Arch", {
        dishes: ["Miso", "Tea"],
        // A server or list from before may still say this, and nobody is shown it.
        wouldGoBack: true,
        photos: ["p.jpg"],
        note: "Ask for the counter",
      }),
      entry("sam", "s2", "Noodle Arch", { visitedOn: "2026-11-02", score: 7, wouldGoBack: false }),
    ];
    await open(placeUrl("Noodle Arch"));
    expect(await screen.findByText("Today, Ramen")).toBeOnTheScreen();
    expect(screen.getByText(/^1 Dec.*, Miso, Tea$/)).toBeOnTheScreen();
    expect(screen.getByText(/^2 Nov/)).toBeOnTheScreen();
    expect(screen.queryByText(/go back/)).toBeNull();
    expect(screen.getByText("Ask for the counter")).toBeOnTheScreen();
    expect(screen.getByRole("imagebutton", { name: "Photo 1 from Sam’s visit" })).toBeOnTheScreen();
    // Both of Sam's visits count, as one score.
    expect(screen.getByLabelText("Sam’s score, 7.5 out of 10")).toBeOnTheScreen();
    await fireEvent(
      screen.getByRole("imagebutton", { name: "Photo 1 from Sam’s visit" }),
      "error",
      {
        nativeEvent: { error: "404" },
      },
    );
    expect(screen.queryByRole("image", { name: "Photo 1 from Sam’s visit" })).toBeNull();
    await press(/^Edit your visit/);
    expect(screen).toHavePathname("/visit/a1");
    // Looking at one place doesn't mean having seen the whole list.
    expect(seen()).toEqual([]);
  });

  it("shows everyone's own score in a group", async () => {
    list = listOf(["alex", "mina", "sam"]);
    entries = [
      entry("mina", "m1", "Noodle Arch", { score: 9 }),
      entry("sam", "s1", "Noodle Arch", { score: 6 }),
    ];
    await open(placeUrl("Noodle Arch"));
    expect(await screen.findByLabelText("Average of 2 people, 7.5 out of 10")).toBeOnTheScreen();
    expect(screen.getAllByLabelText("Mina’s score, 9 out of 10")).toHaveLength(2);
    expect(screen.getAllByLabelText("Sam’s score, 6 out of 10")).toHaveLength(2);
    await press("I’ve been too");
    expect(screen).toHaveSearchParams({ listId: "us", from: "mina", entry: "m1" });
  });

  it("reacts with one tap and takes it back, and says when that failed", async () => {
    const fire = (personId: string) => ({ personId, reaction: "fire", at: 6 });
    entries = [entry("sam", "s1", "Noodle Arch", {}, { reactions: [fire("sam")] })];
    answers[`PUT ${sam}/reactions/fire`] = () => {
      entries[0]!.reactions = [fire("sam"), fire("alex")];
      return done();
    };
    await open(placeUrl("Noodle Arch"));
    await press("Fire, 1 from Sam");
    expect(await screen.findByRole("button", { name: "Fire, 2 from Sam and you" })).toBeSelected();
    // There is no answer for taking it back, as without signal.
    await press("Fire, 2 from Sam and you");
    expect(await screen.findByRole("alert")).toHaveTextContent(/no connection/);
    expect(button("Fire, 2 from Sam and you")).toBeSelected();
    expect(changes().map(({ method }) => method)).toEqual(["PUT", "DELETE"]);
    expect(button("Yum")).not.toBeSelected();
  });

  it("keeps a comment that didn't send, and never says it twice", async () => {
    const scroll = jest.spyOn(FlatList.prototype, "scrollToIndex").mockReturnValue(undefined);
    entries = [entry("sam", "s1", "Noodle Arch", {})];
    await open(placeUrl("Noodle Arch"));
    const box = await screen.findByLabelText("Say something to Sam");
    expect(screen.queryByRole("button", { name: "Send comment" })).toBeNull();
    await fireEvent.changeText(box, "   ");
    expect(screen.queryByRole("button", { name: "Send comment" })).toBeNull();
    await fireEvent.changeText(box, "You were right.");
    await press("Send comment");
    expect(await screen.findByRole("alert")).toHaveTextContent(/Your words are still here/);
    await press("Send comment");
    await waitFor(() => expect(changes()).toHaveLength(2));
    const [first, second] = changes();
    expect(second?.path).toBe(first?.path);
    // Other words are another comment, or the server would keep the first ones.
    await fireEvent.changeText(box, "You were right!");
    jest.mocked(globalThis.fetch).mockImplementation(async (address, options) => {
      const path = String(address).replace(/^https:\/\/[^/]+/, "");
      asked.push({ method: options?.method ?? "GET", path, body: undefined });
      if (path === "/lists/us/entries") {
        const said = { id: "c9", personId: "alex", words: "You were right!", at: seconds() };
        entries = [entry("sam", "s1", "Noodle Arch", {}, { comments: [said] })];
        return Response.json({ entries, more: false, asOf: 901 });
      }
      return done();
    });
    await press("Send comment");
    expect(await screen.findByLabelText("You, just now, You were right!")).toBeOnTheScreen();
    expect(changes().at(-1)?.path).not.toBe(first?.path);
    expect(box.props.value).toBe("");
    // It would be hidden below the box otherwise.
    await waitFor(() => expect(scroll).toHaveBeenCalledWith({ index: 0, viewPosition: 1 }));
  });

  it("keeps the words with the visit they were begun for, even when a newer one arrives", async () => {
    entries = [entry("sam", "s1", "Noodle Arch", {})];
    await open(placeUrl("Noodle Arch"));
    await fireEvent.changeText(await screen.findByLabelText("Say something to Sam"), "Told you");
    entries = [
      entry("sam", "s2", "Noodle Arch", { visitedOn: "2026-12-10" }),
      entry("sam", "s1", "Noodle Arch", {}),
    ];
    await act(() => refreshListContent("us"));
    expect(screen.getByText(/^About Sam’s visit, 1 Dec/)).toBeOnTheScreen();
    await press("Send comment");
    await waitFor(() => expect(changes().at(-1)?.path).toMatch(/entries\/s1\/comments/));
    // And they go to nobody else if that visit leaves the list.
    entries = [entry("sam", "s2", "Noodle Arch", { visitedOn: "2026-12-10" })];
    await act(() => refreshListContent("us"));
    expect(button("Send comment")).toBeDisabled();
    await press("Comment to Sam");
    expect(button("Send comment")).toBeEnabled();
  });

  it("shows a visit's comments only once it's tapped, and hides them again", async () => {
    const said = (words: string) => ({
      note: { note: `Note ${words}` },
      talk: { comments: [{ id: words, personId: "sam", words, at: 6 }] },
    });
    const [first, second] = [said("one"), said("two")];
    entries = [
      entry("sam", "s1", "Noodle Arch", { ...first.note, visitedOn: "2026-12-02" }, first.talk),
      entry("sam", "s2", "Noodle Arch", { ...second.note, visitedOn: "2026-12-01" }, second.talk),
    ];
    await open(placeUrl("Noodle Arch"));
    const toggle = await screen.findByRole("button", {
      name: "1 comment on Sam’s visit, 2 Dec",
      expanded: false,
    });
    expect(screen.queryByText("one")).toBeNull();
    await fireEvent.press(screen.getByText("Note one"));
    expect(screen.getByText("one")).toBeOnTheScreen();
    expect(screen.queryByText("two")).toBeNull();
    expect(toggle).toBeExpanded();
    await fireEvent.press(toggle);
    expect(screen.queryByText("one")).toBeNull();
  });

  it("lets you delete your own comments, and the owner any", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    const comments = ["alex", "sam"].map((personId) => ({
      id: `c-${personId}`,
      personId,
      words: `From ${personId}`,
      at: seconds() - 7200,
    }));
    list = { ...list, ownerId: "sam" };
    entries = [entry("sam", "s1", "Noodle Arch", {}, { comments })];
    await open(placeUrl("Noodle Arch"));
    await press(/^2 comments on/);
    expect(await screen.findByLabelText("Sam, 2 hours ago, From sam")).toBeOnTheScreen();
    expect(button("Delete your comment, From alex")).toBeOnTheScreen();
    const choices = jest
      .spyOn(ActionSheetIOS, "showActionSheetWithOptions")
      .mockImplementation(() => undefined);
    await press("More about Sam’s comment, From sam");
    expect(choices.mock.lastCall?.[0].options).toEqual(["Report this comment", "Cancel"]);
    expect(screen.queryByRole("button", { name: /from the list/ })).toBeNull();
    list = { ...list, ownerId: "alex" };
    await act(refreshLists);
    await press("More about Sam’s comment, From sam");
    await act(async () => choices.mock.lastCall?.[1](1));
    expect(changes()).toEqual([]);
    answers["DELETE /lists/us/comments/c-sam"] = () => {
      entries[0]!.comments = comments.slice(0, 1);
      return done();
    };
    await act(async () => alert.mock.calls[0]?.[2]?.at(-1)?.onPress?.());
    await waitFor(() => expect(screen.queryByText("From sam")).toBeNull());
    expect(screen.getByText("From alex")).toBeOnTheScreen();
  });

  it("lets the owner take a visit out, and goes back when nothing is left", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    entries = [entry("sam", "s1", "Noodle Arch", {})];
    await open();
    await openRow(/^Noodle Arch/);
    await press("Remove Sam’s from the list");
    expect(alert.mock.calls[0]?.[1]).toMatch(/here again.*can’t be undone/);
    expect(changes().filter(({ method }) => method === "DELETE")).toEqual([]);
    answers[`DELETE ${sam}`] = () => {
      entries = [];
      return done();
    };
    await act(async () => alert.mock.calls[0]?.[2]?.at(-1)?.onPress?.());
    await waitFor(() => expect(screen).toHavePathname("/list/us"));
    expect(screen.getByText("Nothing here yet")).toBeOnTheScreen();
  });

  it("offers a first visit to somewhere people only want to go", async () => {
    entries = [entry("sam", "w1", "Copper Loaf", undefined)];
    await open(placeUrl("Copper Loaf"));
    expect(await screen.findByText("Wants to try it")).toBeOnTheScreen();
    expect(screen.queryByLabelText(/out of 10/)).toBeNull();
    await press("I’ve been");
    expect(screen).toHaveSearchParams({ listId: "us", from: "sam", entry: "w1" });
  });

  it("says when the place isn't in the list", async () => {
    await open(placeUrl("Nowhere"));
    expect(await screen.findByText("This place isn’t in the list any more")).toBeOnTheScreen();
  });

  it("says when there's no signal and nothing kept", async () => {
    noSignal();
    await open(placeUrl("Nowhere"));
    expect(await screen.findByRole("alert")).toHaveTextContent(/no connection/);
    await press("Back");
    // A link straight here has the diary behind it.
    expect(screen).toHavePathname("/");
  });

  it("shows someone else's words only as text", async () => {
    const words = "https://example.com <b>look</b>";
    entries = [
      entry(
        "sam",
        "s1",
        "Noodle Arch",
        {},
        {
          comments: [{ id: "c", personId: "sam", words, at: 6 }],
        },
      ),
    ];
    await open(placeUrl("Noodle Arch"));
    await press(/^1 comment on/);
    expect(await screen.findByText(words)).toBeOnTheScreen();
    expect(screen.queryByRole("link")).toBeNull();
  });
});
