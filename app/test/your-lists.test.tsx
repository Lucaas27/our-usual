import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import * as Apple from "expo-apple-authentication";
import { router } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import { Alert, Share } from "react-native";
import { type Profile, readAccount, signIn } from "../src/account";
import { db } from "../src/db";
import { refreshListContent, refreshLists } from "../src/lists";
import { saveVisit } from "../src/places";
import { readSetting } from "../src/settings";
import { signOutAndClear } from "../src/sync";

// Its stand-in in tests gives nothing.
jest.mock("expo-crypto", () => ({ randomUUID: () => globalThis.crypto.randomUUID() }));

/** A stand-in for our server. The lists are what it has now, and answers can be changed. */
type List = {
  id: string;
  name: string;
  audience: string;
  ownerId: string;
  news: number;
  links?: number;
  people: { id: string; name: string | null; photo: string | null; joined: boolean }[];
  shown?: boolean | null;
};
let profile: Profile;
let lists: List[];
let invitations: { id: string; name: string; from: string | null }[];
let answers: Record<string, () => Response>;
let asked: { method: string; path: string; body: unknown }[];

const code = "c".repeat(43);
const done = () => new Response(null, { status: 204 });
const refused = (error: string, status = 404) => Response.json({ error }, { status });
const member = (id: string, name: string | null, joined = true) => ({
  id,
  name,
  photo: null,
  joined,
});
const alex = member("alex", "Alex");
const listOf = (id: string, name: string, more: Partial<List> = {}): List => ({
  id,
  name,
  audience: "people",
  ownerId: "alex",
  news: 0,
  people: [alex],
  ...more,
});

beforeEach(() => {
  profile = { id: "alex", name: "Alex", photo: null, signIns: ["apple"] };
  lists = [];
  invitations = [];
  asked = [];
  answers = {
    "POST /sign-in/code": () => Response.json({ code: "one-time" }),
    "POST /sign-in": () => Response.json({ key: "secret-key", profile }),
    "GET /me": () => Response.json(profile),
    "POST /diary/changes": done,
    "GET /diary/changes?since=0": () => Response.json({ changes: [], next: 0, more: false }),
    "POST /sign-out": done,
    "GET /lists": () => Response.json({ lists, invitations }),
    "POST /invitations/look": () => Response.json({ name: "Lisbon", from: "Priya" }),
  };
  jest.spyOn(globalThis, "fetch").mockImplementation(async (address, options) => {
    const path = String(address).replace(/^https:\/\/[^/]+/, "");
    const method = options?.method ?? "GET";
    const body = typeof options?.body === "string" ? JSON.parse(options.body) : options?.body;
    asked.push({ method, path, body });
    const answer = answers[`${method} ${path}`];
    if (!answer) throw new Error("no signal");
    return answer();
  });
  jest.mocked(Apple.signInAsync).mockResolvedValue({
    identityToken: "token",
    fullName: { givenName: "Alex" },
  } as never);
  jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  jest.spyOn(Share, "share").mockResolvedValue({ action: "sharedAction", activityType: undefined });
});
afterEach(async () => {
  await act(signOutAndClear);
  jest.restoreAllMocks();
});

const signedIn = () => act(async () => void (await signIn("apple")));
const open = (initialUrl: string) => renderRouter("./src/app", { initialUrl });
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const tab = (name: string) => screen.getByRole("tab", { name });
const press = (name: string | RegExp) => fireEvent.press(button(name));
const sent = (method: string, path: string) =>
  asked.filter((one) => one.method === method && one.path === path);
/** Checks what a question says, then says yes to it. */
async function agree(words: RegExp) {
  const [title, text, buttons] = jest.mocked(Alert.alert).mock.lastCall ?? [];
  expect(`${title} ${text}`).toMatch(words);
  await act(async () => buttons?.[1]?.onPress?.());
}

describe("your lists", () => {
  it("is one tap from the diary, which stays as it was", async () => {
    saveVisit({ place: { name: "Test Café", kind: "Coffee" }, score: 8 });
    await open("/");
    await press("Rating");
    await fireEvent.press(tab("Discover"));
    expect(screen).toHavePathname("/lists");
    expect(tab("Discover")).toBeSelected();
    expect(tab("My lists")).toBeSelected();
    await fireEvent.press(tab("Diary"));
    expect(screen).toHavePathname("/");
    expect(button("Rating, highest first")).toBeSelected();
  });

  it("shares Discover with the public lists, which opens on the one you used last", async () => {
    await open("/");
    await fireEvent.press(tab("Discover"));
    await fireEvent.press(tab("Public lists"));
    expect(screen).toHavePathname("/public");
    expect(tab("Discover")).toBeSelected();
    // Already there.
    await fireEvent.press(tab("Discover"));
    expect(screen).toHavePathname("/public");
    await fireEvent.press(tab("Diary"));
    await fireEvent.press(tab("Discover"));
    expect(screen).toHavePathname("/public");
    await fireEvent.press(tab("My lists"));
    await fireEvent.press(tab("Diary"));
    await fireEvent.press(tab("Discover"));
    expect(screen).toHavePathname("/lists");
  });

  it("has a search and a choice of whose once there are more than ten", async () => {
    const sam = member("sam", "Sam");
    lists = Array.from({ length: 10 }, (_, index) => listOf(`l${index}`, `List ${index}`));
    saveVisit({ place: { name: "Test Café", kind: "Coffee" }, score: 8, lists: ["l3"] });
    await signedIn();
    await open("/lists");
    expect(await screen.findByRole("button", { name: /^List 3/ })).toBeOnTheScreen();
    expect(screen.queryByLabelText("Find a list")).toBeNull();
    lists.push(listOf("us", "Lunches", { ownerId: "sam", people: [alex, sam], news: 2 }));
    await act(refreshLists);
    const names = () =>
      screen
        .getAllByRole("button", { name: /^(List|Lunches)/ })
        .map((one) => one.props.accessibilityLabel.split(",")[0]);
    expect(names().slice(0, 3)).toEqual(["Lunches", "List 3", "List 0"]);
    await press("Yours");
    expect(names()).not.toContain("Lunches");
    await press("Shared with you");
    expect(names()).toEqual(["Lunches"]);
    await fireEvent.changeText(screen.getByLabelText("Find a list"), "list 3");
    expect(screen.getByText("No list or person called “list 3”.")).toBeOnTheScreen();
    await press("All");
    expect(names()).toEqual(["List 3"]);
    await fireEvent.changeText(screen.getByLabelText("Find a list"), "sam");
    expect(names()).toEqual(["Lunches"]);
  });

  it("says in the menu when a list has something new, without opening the lists", async () => {
    lists = [listOf("us", "Us", { people: [alex, member("sam", "Sam")], news: 2 })];
    await signedIn();
    await open("/");
    expect(await screen.findByRole("tab", { name: "Discover, something new" })).toBeOnTheScreen();
  });

  it("logs a visit from any page under the menu, and comes back to it", async () => {
    await open("/lists");
    await press("Log a visit");
    expect(screen).toHavePathname("/log");
    await press("Close");
    expect(screen).toHavePathname("/lists");
  });

  it("explains that lists need an account, and comes back after signing in", async () => {
    lists = [listOf("us", "Us")];
    await open("/lists");
    expect(screen.getByRole("header", { name: "Lists need an account" })).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: "Make a list" })).toBeNull();
    expect(sent("GET", "/lists")).toEqual([]);
    await press("Sign in or create an account");
    await press("Sign in with Apple");
    expect(await screen.findByRole("button", { name: /^Us,/ })).toBeOnTheScreen();
    expect(screen).toHavePathname("/lists");
  });

  it("shows whose each list is, who is in it and how much is new", async () => {
    const [sam, tom] = [member("sam", "Sam"), member("tom", "Tom")];
    lists = [
      listOf("us", "Us", { news: 3, people: [alex, sam] }),
      listOf("solo", "Best flat whites", { audience: "me" }),
      listOf("waiting", "Sundays", { people: [alex, member("jo", "Jo", false)] }),
      listOf("lisbon", "Lisbon", { ownerId: "tom", people: [sam, tom, alex, member("x", null)] }),
    ];
    await signedIn();
    await open("/lists");
    expect(await screen.findByRole("button", { name: "Us, With Sam, 3 new" })).toBeOnTheScreen();
    expect(button("Best flat whites, Only you")).toBeOnTheScreen();
    expect(button("Sundays, Nobody else yet")).toBeOnTheScreen();
    expect(screen.getByRole("header", { name: "Shared with you" })).toBeOnTheScreen();
    await press("Lisbon, Tom and 2 others");
    expect(screen).toHavePathname("/list/lisbon");
  });

  it("counts a place once, however many have been there", async () => {
    lists = [listOf("us", "Us", { people: [alex, member("sam", "Sam")] })];
    const entry = (id: string, personId: string, name: string) => ({
      id,
      personId,
      addedAt: 1,
      kind: "want",
      body: { place: { name, kind: "Coffee" } },
      comments: [],
      reactions: [],
    });
    answers["GET /lists/us/entries"] = () =>
      Response.json({
        entries: [
          entry("a", "alex", "Test Café"),
          entry("b", "sam", "test café"),
          entry("c", "sam", "Copper Loaf"),
        ],
        more: false,
        asOf: 9,
      });
    await act(async () => saveVisit({ place: { name: "Test Café", kind: "Coffee" }, score: 8 }));
    await signedIn();
    await act(refreshLists);
    await act(() => refreshListContent("us"));
    await open("/lists");
    expect(button("Us, With Sam, 2 places")).toBeOnTheScreen();
  });

  it("keeps the last answer without signal, says so, and tries again", async () => {
    lists = [listOf("us", "Us")];
    await signedIn();
    await act(refreshLists);
    const answer = answers["GET /lists"]!;
    delete answers["GET /lists"];
    await open("/lists");
    expect(await screen.findByRole("alert")).toHaveTextContent(/no connection/);
    expect(screen.getByText(/as this phone last saw them/)).toBeOnTheScreen();
    expect(button(/^Us,/)).toBeOnTheScreen();
    answers["GET /lists"] = answer;
    await press("Try again");
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });

  it("doesn't call an unknown answer an empty one", async () => {
    delete answers["GET /lists"];
    await signedIn();
    await open("/lists");
    expect(await screen.findByRole("alert")).toBeOnTheScreen();
    expect(screen.queryByText(/as this phone last saw/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Make your first list" })).toBeNull();
  });

  it("joins or says no to a waiting invitation", async () => {
    invitations = [
      { id: "lisbon", name: "Lisbon", from: "Priya" },
      { id: "pubs", name: "Pubs", from: null },
    ];
    await signedIn();
    await open("/lists");
    expect(await screen.findByText("Priya invited you to “Lisbon”")).toBeOnTheScreen();
    expect(screen.getByText("Someone invited you to “Pubs”")).toBeOnTheScreen();

    await press("Join Lisbon");
    expect(await screen.findByRole("alert")).toHaveTextContent(/no connection/);
    answers["POST /lists/lisbon/join"] = () => {
      invitations = invitations.slice(1);
      lists = [listOf("lisbon", "Lisbon", { ownerId: "p", people: [member("p", "Priya"), alex] })];
      return done();
    };
    await press("Join Lisbon");
    expect(await screen.findByRole("button", { name: "Lisbon, Priya" })).toBeOnTheScreen();

    answers["DELETE /lists/pubs/people/alex"] = () => {
      invitations = [];
      return done();
    };
    await press("Decline Pubs");
    await waitFor(() => expect(screen.queryByText(/invited you/)).toBeNull());
    expect(sent("DELETE", "/lists/pubs/people/alex")).toHaveLength(1);
  });
});

describe("making a list", () => {
  it("makes only one when the first answer is lost", async () => {
    await signedIn();
    await open("/lists");
    await fireEvent.press(await screen.findByRole("button", { name: "Make your first list" }));
    expect(screen).toHavePathname("/share/new");
    expect(button("Make the list")).toBeDisabled();
    await fireEvent.changeText(screen.getByLabelText("Name"), "Us");
    await press("Make the list");
    expect(await screen.findByRole("alert")).toHaveTextContent(/no connection/);

    const { path } = asked.find(({ method }) => method === "PUT")!;
    const id = path.split("/").at(-1)!;
    answers[`PUT ${path}`] = () => {
      lists = [listOf(id, "Us")];
      return done();
    };
    await press("Make the list");
    await waitFor(() => expect(screen).toHavePathname("/lists"));
    expect(sent("PUT", path).map(({ body }) => body)).toEqual([
      { name: "Us", audience: "people" },
      { name: "Us", audience: "people" },
    ]);
    expect(await screen.findByRole("button", { name: /^Us,/ })).toBeOnTheScreen();
  });

  it("invites people before it is made, which makes it once", async () => {
    const tom = member("tom", "Tom");
    lists = [listOf("lisbon", "Lisbon", { ownerId: "tom", people: [tom, alex] })];
    await signedIn();
    await act(refreshLists);
    await open("/share/new");
    await press("Invite someone with a link");
    expect(await screen.findByRole("alert")).toHaveTextContent(/Give the list a name first/);
    expect(asked.filter(({ path }) => /^\/lists\/./.test(path))).toEqual([]);

    await fireEvent.changeText(screen.getByLabelText("Name"), "Us");
    await press("Invite Tom");
    expect(await screen.findByRole("alert")).toHaveTextContent(/no connection/);
    const { path } = asked.find(({ method }) => method === "PUT")!;
    const id = path.split("/").at(-1)!;
    answers[`PUT ${path}`] = () => {
      lists = [lists[0]!, listOf(id, "Us")];
      return done();
    };
    answers[`PUT ${path}/people/tom`] = () => {
      lists[1]!.people = [alex, { ...tom, joined: false }];
      return done();
    };
    answers[`POST ${path}/links`] = () => Response.json({ code });
    await press("Invite Tom");
    expect(await screen.findByLabelText("Tom, Invited, hasn’t answered yet")).toBeOnTheScreen();
    await press("Invite someone with a link");
    await waitFor(() => expect(Share.share).toHaveBeenCalledTimes(1));
    expect(jest.mocked(Share.share).mock.lastCall?.[0]).toMatchObject({
      message: expect.stringMatching(/“Us”/),
    });
    // Once lost and once made. Neither invitation made another.
    expect(sent("PUT", path)).toHaveLength(2);
    await press("Save");
    await waitFor(() => expect(screen).not.toHavePathname("/share/new"));
    expect(sent("PUT", path)).toHaveLength(2);
  });

  it("asks for an account first", async () => {
    await open("/share/new");
    expect(screen.getByRole("header", { name: "Lists need an account" })).toBeOnTheScreen();
    expect(screen.queryByLabelText("Name")).toBeNull();
  });
});

describe("sharing your own list", () => {
  const [sam, jo, tom] = [member("sam", "Sam"), member("jo", "Jo", false), member("tom", "Tom")];
  beforeEach(async () => {
    lists = [
      listOf("us", "Us", { people: [alex, sam, jo] }),
      listOf("lisbon", "Lisbon", { ownerId: "tom", people: [tom, alex, sam] }),
    ];
    await signedIn();
    await act(refreshLists);
  });

  it("shows who joined and who hasn't answered, and removes someone only once sure", async () => {
    await open("/share/us");
    expect(screen.getByLabelText("Sam, Joined")).toBeOnTheScreen();
    expect(screen.getByLabelText("Jo, Invited, hasn’t answered yet")).toBeOnTheScreen();
    answers["DELETE /lists/us/people/sam"] = () => {
      lists[0]!.people = [alex, jo];
      return done();
    };
    await press("Remove Sam");
    expect(sent("DELETE", "/lists/us/people/sam")).toEqual([]);
    await agree(
      /Remove Sam\?.*visits and comments leave it.*stay in their diary.*unused links to this list stop/,
    );
    await waitFor(() => expect(screen.queryByLabelText("Sam, Joined")).toBeNull());
    await press("Remove Jo");
    await agree(/Take back the invitation to Jo/);
    expect(await screen.findByRole("alert")).toHaveTextContent(/no connection/);
    expect(screen.getByLabelText(/^Jo,/)).toBeOnTheScreen();
  });

  it("invites someone from another list with one tap", async () => {
    await open("/share/us");
    expect(screen.queryByRole("button", { name: "Invite Sam" })).toBeNull();
    answers["PUT /lists/us/people/tom"] = () => {
      lists[0]!.people = [alex, sam, jo, { ...tom, joined: false }];
      return done();
    };
    await press("Invite Tom");
    expect(await screen.findByLabelText("Tom, Invited, hasn’t answered yet")).toBeOnTheScreen();
    expect(screen.queryByText("People you know")).toBeNull();
  });

  it("opens the share sheet with a new link, and says why when it can't", async () => {
    await open("/share/us");
    answers["POST /lists/us/links"] = () => refused("no_list");
    await press("Invite someone with a link");
    expect(await screen.findByRole("alert")).toHaveTextContent(/deleted or made private/);
    expect(Share.share).not.toHaveBeenCalled();
    answers["POST /lists/us/links"] = () => Response.json({ code });
    await press("Invite someone with a link");
    await waitFor(() => expect(Share.share).toHaveBeenCalledTimes(1));
    expect(jest.mocked(Share.share).mock.lastCall?.[0]).toEqual({
      message: expect.stringMatching(new RegExp(`“Us”.* https://[^ ]+/join#${code}$`)),
    });
  });

  it("stops the links nobody has used, only once sure", async () => {
    await open("/share/us");
    expect(screen.queryByRole("button", { name: "Stop unused links" })).toBeNull();
    answers["POST /lists/us/links"] = () => {
      lists[0]!.links = (lists[0]!.links ?? 0) + 1;
      return Response.json({ code });
    };
    await press("Invite someone with a link");
    expect(await screen.findByText("1 link hasn’t been used yet.")).toBeOnTheScreen();
    await press("Invite someone with a link");
    expect(await screen.findByText("2 links haven’t been used yet.")).toBeOnTheScreen();
    answers["DELETE /lists/us/links"] = () => {
      lists[0]!.links = 0;
      return done();
    };
    await press("Stop unused links");
    expect(sent("DELETE", "/lists/us/links")).toEqual([]);
    await agree(/Stop unused links\?.*Nobody can join with them.*stays in it/);
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Stop unused links" })).toBeNull(),
    );
    expect(sent("DELETE", "/lists/us/links")).toHaveLength(1);
  });

  it("offers no more invitations when the list is full", async () => {
    lists[0]!.people = [alex, ...Array.from({ length: 9 }, (_, n) => member(`p${n}`, `P${n}`))];
    await open("/share/us");
    expect(await screen.findByText(/This list is full/)).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: /^Invite/ })).toBeNull();
  });

  it("asks before keeping a list with people in it to yourself", async () => {
    await open("/share/us");
    await fireEvent.changeText(screen.getByLabelText("Name"), "Ours");
    await fireEvent.press(screen.getByRole("radio", { name: /^Only me/ }));
    expect(screen.queryByText("People in it")).toBeNull();
    answers["PUT /lists/us"] = done;
    await press("Save");
    expect(sent("PUT", "/lists/us")).toEqual([]);
    await agree(
      /Nobody else can open it.*only what you put in it.*comes back if you share it again.*unused links stop working for good/,
    );
    await waitFor(() => expect(screen).not.toHavePathname("/share/us"));
    expect(sent("PUT", "/lists/us")[0]?.body).toEqual({ name: "Ours", audience: "me" });
  });

  it("says that links stop before keeping a list to yourself that nobody has joined yet", async () => {
    lists[0] = listOf("us", "Us", { links: 1 });
    await act(refreshLists);
    await open("/share/us");
    await fireEvent.press(screen.getByRole("radio", { name: /^Only me/ }));
    answers["PUT /lists/us"] = done;
    await press("Save");
    await agree(/Nobody else can open it from now on\. Any unused links stop working for good/);
    await waitFor(() => expect(sent("PUT", "/lists/us")).toHaveLength(1));
  });

  it("opens a private list to others when someone is invited, and asks nothing", async () => {
    lists[0] = listOf("us", "Us", { audience: "me" });
    await act(refreshLists);
    await open("/share/us");
    await fireEvent.press(screen.getByRole("radio", { name: /^People I choose/ }));
    answers["PUT /lists/us"] = () => {
      lists[0] = listOf("us", "Us");
      return done();
    };
    answers["POST /lists/us/links"] = () => Response.json({ code });
    await press("Invite someone with a link");
    await waitFor(() => expect(Share.share).toHaveBeenCalledTimes(1));
    expect(sent("PUT", "/lists/us").map(({ body }) => body)).toEqual([
      { name: "Us", audience: "people" },
    ]);
    expect(Alert.alert).not.toHaveBeenCalled();
  });

  it("deletes the list once sure, and goes to the lists", async () => {
    await open("/lists");
    await press(/^Us,/);
    await act(async () => router.push("/share/us"));
    answers["DELETE /lists/us"] = () => {
      lists = lists.slice(1);
      return done();
    };
    await press("Delete list");
    expect(sent("DELETE", "/lists/us")).toEqual([]);
    await agree(/Delete “Us”\?.*goes for everyone.*stay in the diaries/);
    await waitFor(() => expect(screen).toHavePathname("/lists"));
    expect(screen.queryByRole("button", { name: /^Us,/ })).toBeNull();
  });

  it("lets someone who doesn't own it only look and leave", async () => {
    await open("/share/lisbon");
    expect(screen.getByLabelText("Tom, Made this list")).toBeOnTheScreen();
    expect(screen.getByLabelText("Alex (you), Joined")).toBeOnTheScreen();
    expect(screen.queryByLabelText("Name")).toBeNull();
    expect(screen.queryByRole("button", { name: /Remove|Invite|Delete|Save/ })).toBeNull();
    answers["DELETE /lists/lisbon/people/alex"] = () => {
      lists = lists.slice(0, 1);
      return done();
    };
    await press("Leave list");
    expect(sent("DELETE", "/lists/lisbon/people/alex")).toEqual([]);
    await agree(/Leave “Lisbon”\?.*leave the list too.*need a new invitation/);
    await waitFor(() => expect(screen).toHavePathname("/lists"));
  });

  it("says when a list is gone", async () => {
    await open("/share/nope");
    expect(await screen.findByText(/deleted or made private/)).toBeOnTheScreen();
  });
});

describe("joining with a link", () => {
  const joined = () => {
    lists = [listOf("lisbon", "Lisbon", { ownerId: "p", people: [member("p", "Priya"), alex] })];
    return Response.json({ id: "lisbon" });
  };

  it("keeps the code while a new person signs in and gives their name", async () => {
    // The first time the app is ever opened, it would offer to sign in by itself.
    db.runSync("DELETE FROM settings");
    profile.name = null;
    answers["PATCH /me"] = () => Response.json({ ...profile, name: "Alex" });
    answers["POST /invitations/join"] = joined;
    await open(`/join?code=${code}`);
    expect(
      await screen.findByRole("header", { name: "Priya invited you to “Lisbon”" }),
    ).toBeOnTheScreen();
    expect(screen).toHavePathname("/join");
    expect(readSetting("sign-in-offered")).toBe("yes");
    await press("Sign in to join");
    await press("Sign in with Apple");
    await waitFor(() => expect(screen).toHavePathname("/name"));
    await press("Create my account");
    await waitFor(() => expect(screen).toHavePathname("/join"));
    expect(sent("POST", "/invitations/join")).toEqual([]);
    await press("Join the list");
    await waitFor(() => expect(screen).toHavePathname("/list/lisbon"));
  });

  it("opens from the link itself, and sends the code only in a body", async () => {
    await signedIn();
    answers["POST /invitations/join"] = joined;
    await open(`https://tastediary.lucasgomes.dev/join#${code}`);
    await screen.findByRole("header", { name: "Priya invited you to “Lisbon”" });
    await press("Join the list");
    await waitFor(() => expect(screen).toHavePathname("/list/lisbon"));
    expect(sent("POST", "/invitations/look")[0]?.body).toEqual({ code });
    expect(sent("POST", "/invitations/join")[0]?.body).toEqual({ code, shown: false });
    expect(asked.filter(({ path }) => path.includes(code))).toEqual([]);
  });

  it("comes straight back for someone who has an account, or who changes their mind", async () => {
    await open(`/join?code=${code}`);
    await screen.findByRole("header", { name: /Priya/ });
    await press("Sign in to join");
    await press("Not now");
    expect(screen).toHavePathname("/join");
    await press("Sign in to join");
    await press("Sign in with Apple");
    expect(await screen.findByRole("button", { name: "Join the list" })).toBeOnTheScreen();
    expect(screen).toHavePathname("/join");
  });

  it("says no without telling the server anything", async () => {
    await signedIn();
    await open(`/join?code=${code}`);
    await screen.findByRole("header", { name: /Priya/ });
    await press("Not now");
    expect(screen).toHavePathname("/");
    expect(sent("POST", "/invitations/join")).toEqual([]);
  });

  it("explains a link that was used or ran out, or has no code", async () => {
    answers["POST /invitations/look"] = () => refused("no_invitation");
    await open(`/join?code=${code}`);
    expect(await screen.findByRole("header", { name: /doesn’t work any more/ })).toBeOnTheScreen();
    await press("Your lists");
    expect(screen).toHavePathname("/lists");
    await open("/join");
    expect(screen.getByRole("header", { name: /doesn’t work any more/ })).toBeOnTheScreen();
  });

  it("explains when someone else used the link first, or the list is full", async () => {
    await signedIn();
    await open(`/join?code=${code}`);
    await screen.findByRole("header", { name: /Priya/ });
    answers["POST /invitations/join"] = () => refused("list_full", 409);
    await press("Join the list");
    expect(await screen.findByRole("alert")).toHaveTextContent(/list is full/);
    answers["POST /invitations/join"] = () => refused("no_invitation");
    await press("Join the list");
    expect(await screen.findByRole("header", { name: /doesn’t work any more/ })).toBeOnTheScreen();
  });

  it("says when someone is already in the list", async () => {
    joined();
    answers["POST /invitations/join"] = joined;
    await signedIn();
    await open(`/join?code=${code}`);
    await screen.findByRole("header", { name: /Priya/ });
    await press("Join the list");
    expect(
      await screen.findByRole("header", { name: "You’re already in “Lisbon”" }),
    ).toBeOnTheScreen();
    await press("Open the list");
    expect(screen).toHavePathname("/list/lisbon");
  });

  it("tries again after there was no signal", async () => {
    const answer = answers["POST /invitations/look"]!;
    delete answers["POST /invitations/look"];
    await open(`/join?code=${code}`);
    expect(await screen.findByText(/no connection/)).toBeOnTheScreen();
    answers["POST /invitations/look"] = answer;
    await press("Try again");
    expect(await screen.findByRole("header", { name: /Priya invited you/ })).toBeOnTheScreen();
  });
});

it("tells the truth about names and lists around the account", async () => {
  await signedIn();
  await open("/name");
  expect(screen.getByText(/People you share a list with see your name/)).toBeOnTheScreen();
  expect(
    screen.getByText(/Everyone does if you show your visits in a public list/),
  ).toBeOnTheScreen();
  await open("/settings");
  await press("Delete account");
  expect(screen.getByText(/Lists you made are deleted for everyone/)).toBeOnTheScreen();
  expect(readAccount()).toBeDefined();
});
