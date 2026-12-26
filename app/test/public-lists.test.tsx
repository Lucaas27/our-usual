import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import * as Apple from "expo-apple-authentication";
import { router } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import { Alert } from "react-native";
import { signIn } from "../src/account";
import { db } from "../src/db";
import { refreshListContent, refreshLists } from "../src/lists";
import { reloadPlaces, saveVisit, saveWant } from "../src/places";
import { saveSetting } from "../src/settings";
import { signOutAndClear } from "../src/sync";
import { findTowns } from "../src/towns";

jest.mock("expo-crypto", () => jest.requireActual("node:crypto"));

const done = () => new Response(null, { status: 204 });
const member = (id: string, name: string) => ({ id, name, photo: "v1", joined: true });
const alex = member("alex", "Alex");
const sam = member("sam", "Sam");
const listOf = (audience: string, more: object = {}) => ({
  id: "us",
  name: "Us",
  audience,
  ownerId: "alex",
  news: 0,
  people: [alex, sam],
  shown: null as boolean | null,
  ...more,
});
const entry = (personId: string, id: string, name: string, more: object = {}) => ({
  id,
  personId,
  kind: "visit",
  addedAt: 5,
  body: {
    place: { name, kind: "Coffee", overtureId: `id ${name}`, address: "1 Test Street" },
    visitedOn: "2026-12-01",
    score: 8,
    dishes: ["Flat white"],
    photos: [],
    ...more,
  },
  comments: [],
  reactions: [],
});
const publicOne = (more: object = {}) => ({
  id: "flat",
  name: "Best flat whites",
  ownerId: "sam",
  people: [sam],
  entries: [entry("sam", "s1", "Corner Cup", { note: "Sit by the window", photos: ["one.jpg"] })],
  more: false,
  asOf: 900,
  ...more,
});
const found = {
  id: "flat",
  name: "Best flat whites",
  ownerId: "sam",
  owner: "Sam",
  places: 8,
  photos: [{ personId: "sam", id: "s1", photo: "one.jpg" }],
};
const manchester = { latitude: 53.481, longitude: -2.237, km: 8 };
const search = "POST /public/lists/search";

let answers: Record<string, () => Response>;
let asked: { method: string; path: string; body: unknown }[];
let lists: ReturnType<typeof listOf>[];

beforeEach(async () => {
  db.execSync(
    "DELETE FROM visits; DELETE FROM wants; DELETE FROM places; DELETE FROM unsent; DELETE FROM settings;",
  );
  reloadPlaces();
  asked = [];
  lists = [];
  answers = {
    "POST /sign-in/code": () => Response.json({ code: "one-time" }),
    "POST /sign-in": () =>
      Response.json({
        key: "secret-key",
        profile: { id: "alex", name: "Alex", photo: null, signIns: ["apple"] },
      }),
    "POST /sign-out": done,
    "GET /lists": () => Response.json({ lists, invitations: [] }),
    [search]: () => Response.json({ lists: [found], more: false }),
    "GET /public/lists/flat": () => Response.json(publicOne()),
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
  jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  jest.mocked(Apple.signInAsync).mockResolvedValue({ identityToken: "token" } as never);
  await act(async () => void (await signIn("apple")));
});
afterEach(async () => {
  await act(signOutAndClear);
  jest.restoreAllMocks();
});

const open = (initialUrl: string) => renderRouter("./src/app", { initialUrl });
const button = (name: string | RegExp) => screen.findByRole("button", { name });
const press = async (name: string | RegExp) => fireEvent.press(await button(name));
const sent = (method: string) => asked.filter((one) => one.method === method);
const question = () => {
  const [title, text] = jest.mocked(Alert.alert).mock.lastCall ?? [];
  return `${title}\n${text}`;
};
const agree = () => act(async () => jest.mocked(Alert.alert).mock.lastCall?.[2]?.[1]?.onPress?.());

it("finds towns by name, the biggest first, and tells apart those that share one", () => {
  expect(findTowns("")[0]?.name).toBe("London");
  expect(findTowns("newport").map(({ county }) => county)).toEqual(
    expect.arrayContaining(["", "Isle of Wight", "Essex"]),
  );
  expect(findTowns("salf")[0]).toMatchObject({ name: "Salford" });
  expect(findTowns("nowhere at all")).toEqual([]);
});

describe("browsing", () => {
  it("asks for a town once, then finds lists there by kind of place", async () => {
    answers[search] = () => {
      const isByKind = JSON.stringify(asked.at(-1)?.body).includes("kind");
      return Response.json({ lists: isByKind ? [] : [found], more: false });
    };
    await open("/lists");
    await fireEvent.press(screen.getByRole("tab", { name: "Public lists" }));
    expect(screen).toHavePathname("/public");
    expect(asked.some(({ path }) => path.startsWith("/public"))).toBe(false);
    await press("Choose a town");
    await fireEvent.changeText(screen.getByLabelText("Town"), "manch");
    await press("Manchester");
    expect(await button("Best flat whites, By Sam, 8 places in Manchester")).toBeOnTheScreen();
    expect(screen.getByText("1 list with places here")).toBeOnTheScreen();
    await press("Pub or bar");
    expect(await screen.findByText(/^No public lists here yet for pubs or bars/)).toBeOnTheScreen();
    // The town goes in the body, never in the address, which can be recorded.
    const searches = asked.filter(({ path }) => path.startsWith("/public"));
    expect(searches.map(({ path }) => path)).toEqual(Array(2).fill("/public/lists/search"));
    expect(searches.map(({ body }) => body)).toEqual([
      manchester,
      { ...manchester, kind: "Pub or bar" },
    ]);
    await fireEvent.press(screen.getByRole("tab", { name: "Diary" }));
    await fireEvent.press(screen.getByRole("tab", { name: "Public lists" }));
    expect(await button("Manchester, change town")).toBeOnTheScreen();
  });

  it("says when there's no signal, and tries again", async () => {
    saveSetting("town", "Manchester, ");
    const answer = answers[search]!;
    delete answers[search];
    await open("/public");
    expect(await screen.findByRole("alert")).toHaveTextContent(/no connection/);
    answers[search] = answer;
    await press("Try again");
    expect(await button(/^Best flat whites/)).toBeOnTheScreen();
  });

  it("opens a list this person is in as one of their own", async () => {
    saveSetting("town", "Manchester, ");
    lists = [listOf("public")];
    answers[search] = () =>
      Response.json({ lists: [{ ...found, id: "us", name: "Us", ownerId: "alex" }], more: false });
    await act(refreshLists);
    await open("/public");
    await press("Us, Yours, 8 places in Manchester");
    expect(screen).toHavePathname("/list/us");
  });
});

describe("someone else's public list", () => {
  it("shows places with their notes, and saves one to try", async () => {
    await open("/public/flat");
    expect(await screen.findByText("By Sam, 1 place")).toBeOnTheScreen();
    expect(screen.getByText("Sit by the window")).toBeOnTheScreen();
    expect(screen.getByLabelText("Sam’s score, 8 out of 10")).toBeOnTheScreen();
    const [photo] = screen.getAllByTestId("shared-photo", { includeHiddenElements: true });
    expect(photo?.props.source.uri).toMatch(
      /\/public\/lists\/flat\/people\/sam\/visits\/s1\/photos\/one\.jpg$/,
    );
    const face = screen.getByTestId("member-photo", { includeHiddenElements: true });
    expect(face.props.source.uri).toMatch(/\/public\/lists\/flat\/people\/sam\/photo\?v=v1$/);
    expect(screen.queryByText(/Edit|Add to|Log a visit/)).toBeNull();
    await press("Want to try Corner Cup");
    expect(await screen.findByText("On your want to try list")).toBeOnTheScreen();
    // The note is Sam's, and stays theirs.
    expect(db.getAllSync("SELECT note, lists FROM wants")).toEqual([{ note: null, lists: "[]" }]);
    await fireEvent.press(screen.getByLabelText("Photos of Corner Cup"));
    expect(screen.getByText("Sam, December 2026")).toBeOnTheScreen();
  });

  it("says the month of a visit and never a day, also when it was yesterday", async () => {
    // The server gives the first of the month. The clock says the next day.
    jest.useFakeTimers({
      now: new Date(2026, 11, 2, 12),
      doNotFake: ["setTimeout", "setInterval"],
    });
    try {
      const mine = { ...entry("sam", "s2", "Corner Cup"), reactions: [] };
      answers["GET /public/lists/flat"] = () =>
        Response.json(publicOne({ entries: [...publicOne().entries, mine] }));
      await open("/public/flat");
      expect(await screen.findByText("Coffee, December 2026")).toBeOnTheScreen();
      await press("Comment on Corner Cup");
      expect(await screen.findAllByText(/^December 2026, Flat white/)).toHaveLength(2);
      expect(screen.getByText("About Sam’s visit, December 2026")).toBeOnTheScreen();
      expect(screen.queryByText(/yesterday|today|1 Dec/i)).toBeNull();
      expect(screen.queryByLabelText(/yesterday|today|1 Dec/i)).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  it("keeps nothing of it on the phone, and forgets the days when this person leaves", async () => {
    lists = [listOf("public", { id: "flat", ownerId: "sam" })];
    answers["GET /lists/flat/entries"] = () =>
      Response.json({ entries: [entry("sam", "s1", "Corner Cup")], more: false, asOf: 5 });
    await act(refreshLists);
    await act(() => refreshListContent("flat"));
    const kept = () => JSON.stringify(db.getAllSync("SELECT * FROM answers"));
    expect(kept()).toContain("2026-12-01");
    lists = [];
    await act(refreshLists);
    await open("/public/flat");
    expect(await screen.findByText("Coffee, December 2026")).toBeOnTheScreen();
    expect(kept()).not.toContain("2026-12");
  });

  it("knows the places this person has been to or wants to try", async () => {
    const place = (name: string) => ({ name, kind: "Coffee" as const, overtureId: `id ${name}` });
    saveVisit({ place: place("Corner Cup"), score: 8 });
    saveWant(place("Marble Yard"));
    answers["GET /public/lists/flat"] = () =>
      Response.json(
        publicOne({ entries: [entry("sam", "1", "Corner Cup"), entry("sam", "2", "Marble Yard")] }),
      );
    await open("/public/flat");
    expect(await screen.findByText("You’ve been")).toBeOnTheScreen();
    expect(screen.getByText("On your want to try list")).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: /^Want to try/ })).toBeNull();
  });

  it("lets this person comment, react and take it back, but not add a visit", async () => {
    const eve = { id: "eve", name: "Eve", photo: "v2" };
    let comments = [{ id: "c1", personId: "eve", words: "Try the bun", at: 6 }];
    let reactions: object[] = [];
    answers["GET /public/lists/flat"] = () =>
      Response.json(
        publicOne({
          entries: [{ ...entry("sam", "s1", "Corner Cup"), comments, reactions }],
          guests: [eve, { id: "alex", name: "Alex", photo: null }],
        }),
      );
    await open("/public/flat");
    await press("1 comment on Corner Cup");
    expect(await screen.findByText("Try the bun")).toBeOnTheScreen();
    expect(screen).toHavePathname("/public/flat/place/place:id Corner Cup");
    expect(screen.getByLabelText(/^Eve, .*Try the bun/)).toBeOnTheScreen();
    const faces = screen.getAllByTestId("member-photo", { includeHiddenElements: true });
    expect(faces.map(({ props }) => props.source.uri)).toContainEqual(
      expect.stringMatching(/\/public\/lists\/flat\/people\/eve\/photo\?v=v2$/),
    );
    // Only the owner and those they invite can add a visit, and only whoever wrote a comment, or
    // the owner, can delete it.
    expect(screen.queryByRole("button", { name: /been|Log a visit|score|Delete|Take/ })).toBeNull();

    const path = "/lists/flat/people/sam/entries/s1";
    answers[`PUT ${path}/reactions/yum`] = () => {
      reactions = [{ personId: "alex", reaction: "yum", at: 7 }];
      return done();
    };
    await press("Yum");
    expect(await button("Yum, 1 from you")).toBeOnTheScreen();

    jest.mocked(globalThis.fetch).mockClear();
    const respond = jest.mocked(globalThis.fetch).getMockImplementation()!;
    jest.mocked(globalThis.fetch).mockImplementation(async (address, options) => {
      const id = /comments\/([\w-]+)$/.exec(String(address))?.[1];
      if (options?.method === "PUT" && id) {
        const { words } = JSON.parse(String(options.body));
        comments = [...comments, { id, personId: "alex", words, at: 8 }];
        return done();
      }
      if (options?.method === "DELETE" && id) {
        comments = comments.filter((one) => one.id !== id);
        return done();
      }
      return respond(address, options);
    });
    await fireEvent.changeText(screen.getByLabelText("Say something to Sam"), "Going on Sunday");
    await press("Send comment");
    expect(await screen.findByText("Going on Sunday")).toBeOnTheScreen();
    await press("Delete your comment, Going on Sunday");
    await agree();
    await waitFor(() => expect(screen.queryByText("Going on Sunday")).toBeNull());
    // Nothing of a public list is kept on the phone.
    expect(db.getAllSync("SELECT path FROM answers WHERE path LIKE '%flat%'")).toEqual([]);
  });

  it("takes everything off the screen once it isn't public any more", async () => {
    await open("/public/flat");
    expect(await screen.findByText("Sit by the window")).toBeOnTheScreen();
    answers["GET /public/lists/flat"] = () => Response.json({ error: "no_list" }, { status: 404 });
    await act(() => router.push("/credits"));
    await act(() => router.back());
    expect(await screen.findByText("This list isn’t public any more")).toBeOnTheScreen();
    expect(screen.queryByText("Sit by the window")).toBeNull();
  });
});

describe("making a list public", () => {
  it("says what everyone will see, and changes nothing until this person agrees", async () => {
    lists = [listOf("people")];
    await act(refreshLists);
    const visit = { place: { name: "Test Café", kind: "Coffee" as const }, score: 8 };
    saveVisit({ ...visit, note: "Shared", noteShared: true, lists: ["us"] });
    saveVisit({ ...visit, place: { ...visit.place, name: "Other" }, note: "Mine", lists: ["us"] });
    await open("/share/us");
    await fireEvent.press(await screen.findByRole("radio", { name: /^Public/ }));
    await press("Save");
    expect(question()).toMatch(/^Make “Us” public\?/);
    expect(question()).toMatch(/2 visits you put in it/);
    expect(question()).toMatch(/One has a note you share\. Anyone could read that too\./);
    expect(question()).toMatch(/Sam will be asked/);
    expect(sent("PUT")).toEqual([]);
    answers["PUT /lists/us"] = done;
    await agree();
    expect(sent("PUT")).toMatchObject([
      { path: "/lists/us", body: { name: "Us", audience: "public" } },
    ]);
  });

  it("asks before inviting someone makes a new list public", async () => {
    await open("/share/new");
    await fireEvent.changeText(screen.getByLabelText("Name"), "Pubs");
    await fireEvent.press(screen.getByRole("radio", { name: /^Public/ }));
    await press("Invite someone with a link");
    expect(question()).toMatch(/^Make “Pubs” public\?/);
    expect(sent("PUT")).toEqual([]);
  });
});

describe("in someone else's public list", () => {
  const theirs = (shown: boolean | null) => listOf("public", { ownerId: "sam", shown });
  beforeEach(() => {
    answers["GET /lists/us/entries"] = () =>
      Response.json({ entries: [entry("alex", "a1", "Corner Cup")], more: false, asOf: 900 });
    answers["PUT /lists/us/seen"] = done;
    answers["PUT /lists/us/shown"] = () => {
      const { shown } = asked.at(-1)!.body as { shown: boolean };
      lists = [theirs(shown)];
      return done();
    };
  });

  it("asks once whether to show this person's visits, and keeps the answer", async () => {
    lists = [theirs(null)];
    await open("/list/us");
    expect(await screen.findByText("Sam made this list public")).toBeOnTheScreen();
    expect(await screen.findByText(/Your 1 visit, name and photo are hidden/)).toBeOnTheScreen();
    await press("Keep hidden");
    expect(sent("PUT").filter(({ path }) => path.endsWith("/shown"))).toMatchObject([
      { body: { shown: false } },
    ]);
    expect(screen.queryByText("Sam made this list public")).toBeNull();
  });

  it("lets them change their mind", async () => {
    lists = [theirs(false)];
    await open("/share/us");
    const choice = await screen.findByRole("switch", { name: "Show mine to everyone" });
    expect(choice).toHaveProp("value", false);
    await fireEvent(choice, "valueChange", true);
    expect(
      await screen.findByText(/Anyone can see your name, photo, visits and comments/),
    ).toBeOnTheScreen();
  });

  it("asks nothing of its owner, or in a list that isn't public", async () => {
    for (const list of [listOf("public"), { ...theirs(null), audience: "people" }]) {
      lists = [list];
      await act(refreshLists);
      await act(() => refreshListContent("us"));
      const { unmount } = await open("/list/us");
      expect((await screen.findAllByText("Corner Cup")).length).toBeGreaterThan(0);
      expect(screen.queryByText(/made this list public/)).toBeNull();
      await unmount();
    }
  });
});

describe("someone's profile", () => {
  const seat = () => screen.getByRole("header", { name: "Sam" });

  it("opens from their public list, with the lists they show everyone", async () => {
    answers["GET /public/people/sam"] = () =>
      Response.json({
        id: "sam",
        name: "Sam",
        photo: "v1",
        joinedIn: "2026-12",
        lists: [found],
        more: false,
      });
    await open("/public/flat");
    await press("Sam’s profile");
    expect(screen).toHavePathname("/person/sam");
    expect(await button("Best flat whites, Public, 8 places")).toBeOnTheScreen();
    expect(seat()).toBeOnTheScreen();
    expect(screen.getByText("Joined December 2026")).toBeOnTheScreen();
    expect(screen.queryByText(/together/)).toBeNull();
    expect(screen.getByTestId("profile-picture", { includeHiddenElements: true })).toHaveProp(
      "source",
      expect.objectContaining({ uri: expect.stringContaining("/public/lists/flat/people/sam/") }),
    );
    await press(/^Best flat whites/);
    expect(screen).toHavePathname("/public/flat");
  });

  it("shows the lists they share with this person, even without any public ones", async () => {
    lists = [
      listOf("people"),
      listOf("people", { id: "other", name: "Not theirs", people: [alex] }),
    ];
    answers["GET /public/people/sam"] = () =>
      Response.json({ error: "no_person" }, { status: 404 });
    await act(refreshLists);
    await open("/share/us");
    await press("Sam, Joined");
    expect(screen).toHavePathname("/person/sam");
    expect(await screen.findByText("You’re in 1 list together")).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Us, You’re in this one" })).toBeOnTheScreen();
    expect(screen.queryByText("Not theirs")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("lists a public one they are both in once, and works without signal", async () => {
    lists = [listOf("public", { id: "flat", name: "Best flat whites", ownerId: "sam" })];
    await act(refreshLists);
    await open("/person/sam");
    expect(await screen.findByRole("alert")).toHaveTextContent(/no connection/);
    expect(seat()).toBeOnTheScreen();
    answers["GET /public/people/sam"] = () =>
      Response.json({ id: "sam", name: "Sam", photo: null, lists: [found], more: false });
    await press("Try again");
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    expect(screen.getAllByRole("button", { name: /^Best flat whites/ })).toHaveLength(1);
    // An older server doesn't say when they joined.
    expect(screen.queryByText(/^Joined/)).toBeNull();
  });

  it("says so when there is nothing to see any more", async () => {
    answers["GET /public/people/sam"] = () =>
      Response.json({ error: "no_person" }, { status: 404 });
    await open("/person/sam");
    expect(await screen.findByText(/^You can’t see this profile any more/)).toBeOnTheScreen();
  });

  it("isn't offered for yourself, or for someone who hasn't answered", async () => {
    lists = [listOf("people", { people: [alex, { ...sam, joined: false }] })];
    await act(refreshLists);
    await open("/share/us");
    expect(await screen.findByLabelText("Sam, Invited, hasn’t answered yet")).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: /^Sam/ })).toBeNull();
  });
});

describe("joining a list that is already public", () => {
  const promise = /everyone else in TasteDiary sees/;
  it("says that everyone sees it, and tells the server it said so", async () => {
    const us = { id: "us", name: "Us", audience: "public", from: "Sam" };
    answers["GET /lists"] = () => Response.json({ lists, invitations: [us] });
    answers["POST /lists/us/join"] = done;
    await open("/lists");
    expect(await screen.findByText(promise)).toBeOnTheScreen();
    await press("Join Us");
    await waitFor(() => expect(sent("POST").at(-1)).toMatchObject({ body: { shown: true } }));
  });

  it("does the same for a link, but not when the list isn't public", async () => {
    for (const audience of ["public", "people"]) {
      const isPublic = audience === "public";
      answers["POST /invitations/look"] = () =>
        Response.json({ name: "Us", audience, from: "Sam" });
      answers["POST /invitations/join"] = () => Response.json({ id: "us" });
      const view = await open("/join?code=abc");
      await button("Join the list");
      expect(screen.queryByText(promise) !== null).toBe(isPublic);
      await press("Join the list");
      await waitFor(() =>
        expect(sent("POST").at(-1)).toMatchObject({
          path: "/invitations/join",
          body: { code: "abc", shown: isPublic },
        }),
      );
      await view.unmount();
      asked = [];
    }
  });
});

it("names people from outside in the list's own screens", async () => {
  lists = [listOf("public")];
  answers["GET /lists/us/entries"] = () =>
    Response.json({
      entries: [
        {
          ...entry("alex", "a1", "Corner Cup"),
          comments: [{ id: "c1", personId: "eve", words: "Try the bun", at: 6 }],
        },
      ],
      guests: [{ id: "eve", name: "Eve", photo: "v2" }],
      more: false,
      asOf: 900,
    });
  answers["PUT /lists/us/seen"] = done;
  await open("/list/us/place/place:id%20Corner%20Cup");
  await press(/^1 comment on/);
  expect(await screen.findByLabelText(/^Eve, .*Try the bun/)).toBeOnTheScreen();
  expect(await button("More about Eve’s comment, Try the bun")).toBeOnTheScreen();
  const faces = screen.getAllByTestId("member-photo", { includeHiddenElements: true });
  expect(faces.map(({ props }) => props.source.uri)).toContainEqual(
    expect.stringMatching(/\/public\/lists\/us\/people\/eve\/photo\?v=v2$/),
  );
});
