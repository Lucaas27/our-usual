import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import * as Apple from "expo-apple-authentication";
import { renderRouter } from "expo-router/testing-library";
import { openBrowserAsync } from "expo-web-browser";
import { Alert } from "react-native";
import { type Profile, readAccount, signIn } from "../src/account";
import { db } from "../src/db";
import { refreshLists } from "../src/lists";
import { readRecords } from "../src/records";
import { reloadPlaces, saveVisit } from "../src/places";
import { serverAddress } from "../src/server";
import { saveSetting } from "../src/settings";
import { signOutAndClear } from "../src/sync";

jest.mock("expo-crypto", () => jest.requireActual("node:crypto"));

const version = "2026-12-25";
const done = () => new Response(null, { status: 204 });
const refused = () => Response.json({ error: "rules_first" }, { status: 403 });
const alex = { id: "alex", name: "Alex", photo: null, joined: true };
const sam = { ...alex, id: "sam", name: "Sam" };
const open = {
  id: "open",
  name: "Open",
  audience: "public",
  ownerId: "alex",
  news: 0,
  people: [alex],
};
const ours = { ...open, id: "ours", name: "Ours", audience: "people", people: [alex, sam] };

let profile: Profile;
let answers: Record<string, () => Response>;
let asked: { method: string; path: string; body: unknown; canAccept?: string }[];

beforeEach(() => {
  db.execSync(
    "DELETE FROM visits; DELETE FROM wants; DELETE FROM places; DELETE FROM unsent; DELETE FROM settings;",
  );
  // So that the diary underneath doesn't offer to sign in.
  saveSetting("sign-in-offered", "yes");
  reloadPlaces();
  profile = {
    id: "alex",
    name: "Alex",
    photo: null,
    signIns: ["apple"],
    rules: { version, isNew: false },
  };
  asked = [];
  answers = {
    "POST /sign-in/code": () => Response.json({ code: "one-time" }),
    "POST /sign-in": () => Response.json({ key: "secret-key", profile }),
    "POST /sign-out": done,
    "POST /me/refuse-rules": done,
    "GET /me": () => Response.json(profile),
    "POST /me/rules": () => {
      profile = { ...profile, rules: null };
      return Response.json(profile);
    },
    "PATCH /me": () => {
      profile = { ...profile, name: "Priya" };
      return Response.json(profile);
    },
    "GET /lists": () => Response.json({ lists: [open, ours], invitations: [] }),
    "POST /diary/changes": done,
    "GET /diary/changes?since=0": () => Response.json({ changes: [], next: 0, more: false }),
  };
  jest.spyOn(globalThis, "fetch").mockImplementation(async (address, options) => {
    const path = String(address).replace(/^https:\/\/[^/]+/, "");
    const method = options?.method ?? "GET";
    const headers = (options?.headers ?? {}) as Record<string, string>;
    const body = typeof options?.body === "string" ? JSON.parse(options.body) : undefined;
    asked.push({ method, path, body, canAccept: headers["Can-Accept-Rules"] });
    const answer = answers[`${method} ${path}`];
    if (!answer) throw new Error("no signal");
    return answer();
  });
  jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  jest.mocked(Apple.signInAsync).mockResolvedValue({
    identityToken: "token",
    authorizationCode: "apple-code",
    fullName: { givenName: "Priya" },
  } as never);
});
afterEach(async () => {
  await act(signOutAndClear);
  jest.restoreAllMocks();
});

const go = (initialUrl: string) => renderRouter("./src/app", { initialUrl });
const press = async (name: string | RegExp) =>
  fireEvent.press(await screen.findByRole("button", { name }));
const isOnRules = () => waitFor(() => expect(screen).toHavePathname("/rules"));
const accept = async () => {
  await fireEvent.press(screen.getByRole("checkbox", { name: "I’m 13 or over" }));
  await press("Accept");
};
const accepted = () => asked.filter(({ path }) => path === "/me/rules");
const signedIn = async () => {
  await act(async () => void (await signIn("apple")));
  await act(refreshLists);
};

describe("a new account", () => {
  beforeEach(async () => {
    profile = { ...profile, name: null, rules: { version, isNew: true } };
    saveVisit({ place: { name: "Test Café", kind: "Coffee" }, score: 8 });
    await go("/sign-in");
    await press("Sign in with Apple");
    await isOnRules();
  });
  const isDiarySent = () => asked.some(({ path }) => path.startsWith("/diary"));

  it("accepts the rules and says they are old enough, then chooses a name", async () => {
    expect(screen.getByRole("button", { name: "Accept" })).toBeDisabled();
    expect(isDiarySent()).toBe(false);
    await accept();
    await waitFor(() => expect(screen).toHavePathname("/name"));
    expect(accepted()).toMatchObject([{ method: "POST", body: { version }, canAccept: "yes" }]);
    expect(screen.getByLabelText("Name")).toHaveProp("value", "Priya");
    await waitFor(() => expect(isDiarySent()).toBe(true));
  });

  it("isn't used by someone who says no, whose diary stays on the phone", async () => {
    await press("Decline");
    await waitFor(() => expect(readAccount()).toBeUndefined());
    expect(screen).toHavePathname("/");
    expect(isDiarySent()).toBe(false);
    expect(accepted()).toEqual([]);
    expect(asked.find(({ path }) => path === "/me/refuse-rules")).toMatchObject({
      method: "POST",
      body: { appleCode: "apple-code" },
    });
    expect(readRecords().visits).toHaveLength(1);
  });

  it("is signed out after a no without signal too, and keeps the diary on the phone", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    const before = [readRecords(), db.getAllSync("SELECT * FROM unsent")];
    answers = {};
    await press("Decline");
    await waitFor(() => expect(readAccount()).toBeUndefined());
    await waitFor(() => expect(screen).toHavePathname("/"));
    expect([readRecords(), db.getAllSync("SELECT * FROM unsent")]).toEqual(before);
  });

  it("stays on the rules when there's no signal", async () => {
    delete answers["POST /me/rules"];
    await accept();
    expect(await screen.findByText(/There’s no connection/)).toBeOnTheScreen();
    expect(screen).toHavePathname("/rules");
  });
});

describe("an account from before the rules", () => {
  it("is asked when the app opens, and not again after a no", async () => {
    await signedIn();
    await go("/");
    await isOnRules();
    await press("Not now");
    expect(screen).toHavePathname("/");
    expect(readAccount()?.key).toBe("secret-key");
    expect(accepted()).toEqual([]);
    asked = [];
    await go("/");
    await waitFor(() => expect(asked.some(({ path }) => path === "/me")).toBe(true));
    await act(async () => undefined);
    expect(screen).toHavePathname("/");
    // New rules are a new question.
    profile.rules = { version: "2027-01-01", isNew: false };
    await go("/");
    await isOnRules();
  });

  it("is asked after signing in on another phone", async () => {
    await go("/sign-in");
    await press("Sign in with Apple");
    await isOnRules();
    await accept();
    await waitFor(() => expect(screen).toHavePathname("/welcome"));
    expect(readAccount()?.profile.rules).toBeNull();
  });

  it("reads the rules again if they changed meanwhile", async () => {
    await signedIn();
    await go("/rules");
    const save = answers["POST /me/rules"]!;
    answers["POST /me/rules"] = () => {
      profile.rules = { version: "2027-01-01", isNew: false };
      return Response.json({ error: "rules_changed" }, { status: 409 });
    };
    await accept();
    expect(
      await screen.findByText(/^The Terms and Conditions have just changed/),
    ).toBeOnTheScreen();
    answers["POST /me/rules"] = save;
    await press("Accept");
    await waitFor(() => expect(readAccount()?.profile.rules).toBeNull());
    expect(accepted().at(-1)?.body).toEqual({ version: "2027-01-01" });
  });

  it("is shown the rules when the server asks for them first", async () => {
    await signedIn();
    saveSetting("rules-asked", `alex ${version}`);
    answers["PUT /lists/ours"] = refused;
    await go("/share/ours");
    await fireEvent.press(await screen.findByRole("radio", { name: /^Public/ }));
    await press("Save");
    await act(async () => jest.mocked(Alert.alert).mock.lastCall?.[2]?.[1]?.onPress?.());
    await isOnRules();
    await accept();
    await waitFor(() => expect(screen).toHavePathname("/share/ours"));
    expect(screen.getByRole("alert")).toHaveTextContent(/^Accept the Terms and Conditions/);
    answers["PUT /lists/ours"] = done;
    await press("Save");
    await act(async () => jest.mocked(Alert.alert).mock.lastCall?.[2]?.[1]?.onPress?.());
    await waitFor(() => expect(screen).not.toHavePathname("/share/ours"));
  });

  it("is asked before a visit goes in a public list, but not in a private one", async () => {
    await signedIn();
    saveSetting("rules-asked", `alex ${version}`);
    saveVisit({ place: { name: "Test Café", kind: "Coffee" }, score: 8 });
    await go(`/visit/${readRecords().visits[0]!.id}`);
    const box = (name: RegExp) => screen.getByRole("checkbox", { name });
    await fireEvent.press(box(/^Ours/));
    expect(box(/^Ours/)).toBeChecked();
    await fireEvent.press(box(/^Open/));
    await isOnRules();
    await accept();
    await waitFor(() => expect(screen).not.toHavePathname("/rules"));
    expect(box(/^Open/)).not.toBeChecked();
    await fireEvent.press(box(/^Open/));
    expect(box(/^Open/)).toBeChecked();
  });
});

it("opens the whole rules from Settings without an account", async () => {
  await go("/settings");
  await press("Terms and Conditions");
  expect(openBrowserAsync).toHaveBeenCalledWith(`${serverAddress}/terms`, expect.anything());
});

it("opens help and safety from Settings without an account", async () => {
  await go("/settings");
  await press("Help and safety");
  expect(openBrowserAsync).toHaveBeenCalledWith(`${serverAddress}/help`, expect.anything());
});

it("opens what is left to accept from Settings, with a link to the whole rules", async () => {
  await signedIn();
  saveSetting("rules-asked", `alex ${version}`);
  await go("/settings");
  await press("Terms and Conditions");
  await isOnRules();
  await fireEvent.press(screen.getByRole("link", { name: "Read the full terms" }));
  expect(openBrowserAsync).toHaveBeenCalledWith(`${serverAddress}/terms`, expect.anything());
});
