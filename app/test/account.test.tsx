import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import * as Apple from "expo-apple-authentication";
import { AuthRequest, exchangeCodeAsync } from "expo-auth-session";
import { File, Paths } from "expo-file-system";
import { renderRouter } from "expo-router/testing-library";
import { Alert } from "react-native";
import { type Profile, profilePhotoUri, readAccount, savePhoto, signOut } from "../src/account";
import { db } from "../src/db";
import { saveVisit } from "../src/places";
import { readSetting } from "../src/settings";
import { signOutAndClear } from "../src/sync";

/** A stand-in for our server, with one account that either sign-in may open. */
let profile: Profile;
let asked: { method: string; path: string; body: unknown; key?: string }[];
let answers: Record<string, () => Response>;

beforeEach(() => {
  profile = { id: "p1", name: "Sam", photo: null, signIns: ["apple"] };
  asked = [];
  answers = {
    "POST /sign-in/code": () => Response.json({ code: "one-time" }),
    "POST /sign-in": () => Response.json({ key: "secret-key", profile }),
    "GET /me": () => Response.json(profile),
    "POST /diary/changes": () => new Response(null, { status: 204 }),
    "GET /diary/changes?since=0": () => Response.json({ changes: [], next: 0, more: false }),
    "POST /sign-out": () => new Response(null, { status: 204 }),
  };
  jest.spyOn(globalThis, "fetch").mockImplementation(async (address, options) => {
    const path = String(address).replace(/^https:\/\/[^/]+/, "");
    const method = options?.method ?? "GET";
    const headers = (options?.headers ?? {}) as Record<string, string>;
    const body = typeof options?.body === "string" ? JSON.parse(options.body) : options?.body;
    asked.push({ method, path, body, key: headers.Authorization });
    const answer = answers[`${method} ${path}`];
    if (!answer) throw new Error("no signal");
    return answer();
  });
  jest.mocked(Apple.signInAsync).mockResolvedValue({
    identityToken: "apple-token",
    fullName: { givenName: "Priya" },
  } as never);
});

afterEach(async () => {
  await act(signOutAndClear);
  jest.restoreAllMocks();
});

const press = (name: string | RegExp) => fireEvent.press(screen.getByRole("button", { name }));

async function signInWithApple() {
  await renderRouter("./src/app", { initialUrl: "/sign-in" });
  await press("Sign in with Apple");
}

async function openProfile() {
  await waitFor(() => expect(screen).toHavePathname("/welcome"));
  expect(screen.getByRole("header", { name: "Welcome back, Sam" })).toBeOnTheScreen();
  await press("Open my diary");
  expect(screen).toHavePathname("/");
  await press("Your profile");
}

it("signs in with Apple, using our one-time code, and shows the profile", async () => {
  await signInWithApple();
  await waitFor(() => expect(readAccount()?.key).toBe("secret-key"));
  expect(Apple.signInAsync).toHaveBeenCalledWith(expect.objectContaining({ nonce: "one-time" }));
  expect(asked.find(({ path }) => path === "/sign-in")?.body).toEqual({
    provider: "apple",
    token: "apple-token",
  });
  await openProfile();
  expect(screen.getByRole("header", { name: "Sam" })).toBeOnTheScreen();
  expect(screen.getByText("Connected")).toBeOnTheScreen();
});

it("asks a new person what to call them, starting with the name Apple gave", async () => {
  profile.name = null;
  answers["PATCH /me"] = () => Response.json({ ...profile, name: "Priya T" });
  await signInWithApple();
  await waitFor(() => expect(screen).toHavePathname("/name"));
  expect(screen.getByLabelText("Name")).toHaveProp("value", "Priya");
  await fireEvent.changeText(screen.getByLabelText("Name"), "Priya T");
  await press("Create my account");
  await waitFor(() => expect(readAccount()?.profile.name).toBe("Priya T"));
  expect(asked.at(-1)).toMatchObject({ body: { name: "Priya T" }, key: "Bearer secret-key" });
});

it("signs in with Google, asking only for a name, with the same code inside", async () => {
  const claims = btoa(JSON.stringify({ given_name: "Sam" }));
  jest.mocked(AuthRequest).mockImplementation(
    () =>
      ({
        codeVerifier: "verifier",
        promptAsync: async () => ({ type: "success", params: { code: "google-code" } }),
      }) as never,
  );
  jest.mocked(exchangeCodeAsync).mockResolvedValue({ idToken: `x.${claims}.x` } as never);
  await renderRouter("./src/app", { initialUrl: "/sign-in" });
  await press("Sign in with Google");
  await waitFor(() => expect(readAccount()).toBeDefined());
  expect(AuthRequest).toHaveBeenCalledWith(
    expect.objectContaining({ scopes: ["openid", "profile"], extraParams: { nonce: "one-time" } }),
  );
  expect(asked.find(({ path }) => path === "/sign-in")?.body).toEqual({
    provider: "google",
    token: `x.${claims}.x`,
  });
});

it("says nothing when someone closes Apple's sheet, and explains when there's no signal", async () => {
  jest.mocked(Apple.signInAsync).mockRejectedValueOnce({ code: "ERR_REQUEST_CANCELED" });
  await signInWithApple();
  await waitFor(() => expect(Apple.signInAsync).toHaveBeenCalled());
  expect(screen.queryByRole("alert")).toBeNull();
  expect(readAccount()).toBeUndefined();

  delete answers["POST /sign-in/code"];
  await press("Sign in with Apple");
  expect(await screen.findByText(/There’s no connection/)).toBeOnTheScreen();
});

it("connects Google, and explains when it belongs to another account", async () => {
  await signInWithApple();
  jest
    .mocked(AuthRequest)
    .mockImplementation(
      () => ({ promptAsync: async () => ({ type: "success", params: { code: "c" } }) }) as never,
    );
  jest.mocked(exchangeCodeAsync).mockResolvedValue({ idToken: "google-token" } as never);
  answers["POST /me/sign-ins"] = () =>
    Response.json({ error: "has_another_account" }, { status: 409 });
  await openProfile();
  await press("Connect Google");
  expect(await screen.findByText(/already opens a different TasteDiary/)).toBeOnTheScreen();

  answers["POST /me/sign-ins"] = () => Response.json({ ...profile, signIns: ["apple", "google"] });
  await press("Connect Google");
  await waitFor(() => expect(screen.getAllByText("Connected")).toHaveLength(2));
});

it("signs out even without signal, and leaves nothing of the account behind", async () => {
  await signInWithApple();
  await waitFor(() => expect(readAccount()).toBeDefined());
  delete answers["POST /sign-out"];
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  await openProfile();
  await press("Sign out");
  await act(async () => alert.mock.calls[0]?.[2]?.[1]?.onPress?.());
  await waitFor(() => expect(readAccount()).toBeUndefined());
  expect(screen.getByRole("header", { name: "You’re not signed in" })).toBeOnTheScreen();
});

it("says what isn't saved yet, and warns before signing out loses it", async () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  await signInWithApple();
  await openProfile();
  expect(
    await screen.findByRole("button", { name: "Your diary, Everything is saved" }),
  ).toBeOnTheScreen();
  delete answers["POST /diary/changes"];
  await act(async () => saveVisit({ place: { name: "Test Café", kind: "Coffee" }, score: 8 }));
  await press("Your diary, 1 change to save");
  expect(await screen.findByText(/No connection/)).toBeOnTheScreen();
  await press("Sign out");
  expect(alert.mock.lastCall?.[1]).toMatch(/doesn’t have 1 change yet/);

  answers["POST /diary/changes"] = () => new Response(null, { status: 204 });
  await press("Your diary, 1 change to save");
  await screen.findByRole("button", { name: "Your diary, Everything is saved" });
  await press("Sign out");
  expect(alert.mock.lastCall?.[1]).toMatch(/stays in your account/);
  await act(async () => alert.mock.lastCall?.[2]?.[1]?.onPress?.());
  await waitFor(() => expect(readAccount()).toBeUndefined());
  expect(db.getAllSync("SELECT id FROM visits")).toEqual([]);
});

async function openDeleting() {
  await signInWithApple();
  await openProfile();
  await act(async () =>
    saveVisit({ place: { name: "Test Café", kind: "Coffee" }, score: 8, note: "Mine" }),
  );
  await press("Delete account");
  expect(screen.getByText(/erases your 1 visit and 0 photos/)).toBeOnTheScreen();
}

it("deletes the account and the diary once Apple has confirmed it", async () => {
  await openDeleting();
  answers["POST /me/delete"] = () => new Response(null, { status: 204 });
  jest.mocked(Apple.signInAsync).mockResolvedValue({ authorizationCode: "fresh" } as never);
  await press("Delete everything");
  await waitFor(() => expect(readAccount()).toBeUndefined());
  expect(asked.find(({ path }) => path === "/me/delete")).toMatchObject({
    body: { appleCode: "fresh" },
    key: "Bearer secret-key",
  });
  for (const table of ["visits", "places", "unsent", "account_here"]) {
    expect(db.getAllSync(`SELECT * FROM ${table}`)).toEqual([]);
  }
  expect(await screen.findByText("Your diary is only on this phone.")).toBeOnTheScreen();
  expect(screen.queryByText("Delete your account?")).toBeNull();
});

it("deletes nothing when someone changes their mind, or there's no signal", async () => {
  await openDeleting();
  await press("Keep my account");
  expect(screen.queryByText("Delete your account?")).toBeNull();

  await press("Delete account");
  jest.mocked(Apple.signInAsync).mockRejectedValueOnce({ code: "ERR_REQUEST_CANCELED" });
  await press("Delete everything");
  expect(await screen.findByRole("button", { name: "Delete everything" })).toBeEnabled();
  expect(asked.some(({ path }) => path === "/me/delete")).toBe(false);

  await press("Delete everything");
  expect(await screen.findByText(/There’s no connection/)).toBeOnTheScreen();
  expect(readAccount()).toBeDefined();
  expect(db.getAllSync("SELECT note FROM visits")).toEqual([{ note: "Mine" }]);
});

it("still deletes the account when Apple itself has a problem", async () => {
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  await openDeleting();
  answers["POST /me/delete"] = () => new Response(null, { status: 204 });
  jest.mocked(Apple.signInAsync).mockRejectedValueOnce(new Error("Apple is down"));
  await press("Delete everything");
  await waitFor(() => expect(readAccount()).toBeUndefined());
});

it("signs the phone out when the server no longer knows its key", async () => {
  await signInWithApple();
  await waitFor(() => expect(readAccount()).toBeDefined());
  answers["GET /me"] = () => Response.json({ error: "signed_out" }, { status: 401 });
  await renderRouter("./src/app", { initialUrl: "/" });
  await waitFor(() => expect(readAccount()).toBeUndefined());
});

it("sends a small copy of a photo, and keeps one on the phone", async () => {
  await signInWithApple();
  await waitFor(() => expect(readAccount()).toBeDefined());
  answers["PUT /me/photo"] = () => Response.json({ ...profile, photo: "abc" });
  const original = new File(Paths.cache, "me.jpg");
  original.write("a face");
  await act(() => savePhoto(original.uri));
  const sent = asked.at(-1)?.body as Uint8Array;
  expect(new TextDecoder().decode(sent)).toBe("small a face");
  expect(new File(profilePhotoUri()!).textSync()).toBe("small a face");
  expect(original.exists).toBe(false);
  await act(signOut);
  expect(profilePhotoUri()).toBeUndefined();
});

it("shows a photo from the account as soon as it arrives", async () => {
  profile.photo = "abc";
  let arrive: (photo: Response) => void = () => undefined;
  answers["GET /me/photo"] = () => new Promise<Response>((done) => (arrive = done)) as never;
  await signInWithApple();
  await waitFor(() => expect(readAccount()).toBeDefined());
  await renderRouter("./src/app", { initialUrl: "/profile" });
  expect(screen.queryByTestId("face-photo")).toBeNull();
  await act(async () => arrive(new Response("a face")));
  expect(await screen.findByTestId("face-photo")).toBeOnTheScreen();
});

it("offers to sign in the first time only", async () => {
  db.runSync("DELETE FROM settings");
  await renderRouter("./src/app", { initialUrl: "/" });
  await waitFor(() => expect(screen).toHavePathname("/sign-in"));
  await press("Not now");
  expect(screen).toHavePathname("/");
  await renderRouter("./src/app", { initialUrl: "/" });
  expect(screen).toHavePathname("/");
});

it("remembers the look someone chose", async () => {
  await renderRouter("./src/app", { initialUrl: "/profile" });
  await press("Switch to light");
  expect(readSetting("look")).toBe("light");
  await press("Switch to dark");
  expect(readSetting("look")).toBe("dark");
});
