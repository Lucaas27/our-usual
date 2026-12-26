import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import * as Apple from "expo-apple-authentication";
import { AuthRequest, exchangeCodeAsync } from "expo-auth-session";
import Constants from "expo-constants";
import { Directory, File, Paths } from "expo-file-system";
import { renderRouter } from "expo-router/testing-library";
import { openBrowserAsync } from "expo-web-browser";
import { Alert, Appearance, Linking } from "react-native";
import {
  call,
  forgetAccount,
  type Profile,
  profilePhotoUri,
  readAccount,
  savePhoto,
  signOut,
} from "../src/account";
import { db } from "../src/db";
import { saveVisit } from "../src/places";
import { readSetting } from "../src/settings";
import { serverAddress } from "../src/server";
import { signOutAndClear, sync } from "../src/sync";

/** A stand-in for our server, with one account that either sign-in may open. */
let profile: Profile;
let asked: { method: string; path: string; body: unknown; key?: string; model?: string }[];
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
    asked.push({ method, path, body, key: headers.Authorization, model: headers["Device-Model"] });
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
  await fireEvent.press(screen.getByRole("tab", { name: "Your profile" }));
}

async function openSettings() {
  await openProfile();
  await press("Settings");
  expect(screen).toHavePathname("/settings");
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
  expect(screen.queryByText("Sign in or create an account")).toBeNull();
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

it("shows the best places first, and opens one", async () => {
  await signInWithApple();
  await openProfile();
  expect(screen.getByText(/show here, once you’ve logged a visit/)).toBeOnTheScreen();
  await act(async () => {
    for (const [name, score] of [
      ["Fourth", 6],
      ["Best", 9.4],
      ["Third", 7],
      ["Second", 8],
    ] as const)
      saveVisit({ place: { name, kind: "Coffee" }, score });
  });
  expect(screen.getByText("4 places, 4 visits")).toBeOnTheScreen();
  const plates = screen.getAllByRole("button", { name: /out of 10$/ });
  expect(plates.map((plate) => plate.props.accessibilityLabel)).toEqual([
    "Second, 8 out of 10",
    "Best, 9.4 out of 10",
    "Third, 7 out of 10",
  ]);
  await press("Best, 9.4 out of 10");
  expect(screen.getByRole("header", { name: "Best" })).toBeOnTheScreen();
});

it("shows this person's lists and the people in them", async () => {
  const person = (id: string, name: string, joined = true) => ({ id, name, photo: null, joined });
  answers["GET /lists"] = () =>
    Response.json({
      lists: [
        {
          id: "us",
          name: "Us",
          audience: "people",
          ownerId: "p1",
          news: 0,
          people: [person("p1", "Sam"), person("priya", "Priya"), person("tom", "Tom", false)],
        },
        {
          id: "whites",
          name: "Best flat whites",
          audience: "public",
          ownerId: "p1",
          news: 0,
          people: [person("p1", "Sam"), person("priya", "Priya")],
        },
      ],
      invitations: [],
    });
  await signInWithApple();
  await openProfile();
  expect(await screen.findByRole("button", { name: "Us, With Priya" })).toBeOnTheScreen();
  expect(screen.getByRole("button", { name: "Best flat whites, Public" })).toBeOnTheScreen();
  // Someone in two lists shows once, and someone who hasn't answered doesn't show.
  expect(screen.getAllByRole("button", { name: "Priya" })).toHaveLength(1);
  expect(screen.queryByRole("button", { name: "Tom" })).toBeNull();
  await press("Priya");
  expect(screen).toHavePathname("/person/priya");
});

it("signs out even without signal, and leaves nothing of the account behind", async () => {
  await signInWithApple();
  await waitFor(() => expect(readAccount()).toBeDefined());
  delete answers["POST /sign-out"];
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  await openSettings();
  await press("Sign out");
  await act(async () => alert.mock.calls[0]?.[2]?.[1]?.onPress?.());
  await waitFor(() => expect(readAccount()).toBeUndefined());
  expect(screen.getByRole("header", { name: "You’re not signed in" })).toBeOnTheScreen();
});

it("warns before signing out loses what isn't saved yet", async () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  await signInWithApple();
  await openSettings();
  delete answers["POST /diary/changes"];
  await act(async () => saveVisit({ place: { name: "Test Café", kind: "Coffee" }, score: 8 }));
  await press("Sign out");
  expect(alert.mock.lastCall?.[1]).toMatch(/doesn’t have 1 change yet/);

  answers["POST /diary/changes"] = () => new Response(null, { status: 204 });
  await act(sync);
  await press("Sign out");
  expect(alert.mock.lastCall?.[1]).toMatch(/stays in your account/);
  await act(async () => alert.mock.lastCall?.[2]?.[1]?.onPress?.());
  await waitFor(() => expect(readAccount()).toBeUndefined());
  expect(db.getAllSync("SELECT id FROM visits")).toEqual([]);
});

async function openDeleting() {
  await signInWithApple();
  await openSettings();
  await act(async () =>
    saveVisit({ place: { name: "Test Café", kind: "Coffee" }, score: 8, note: "Mine" }),
  );
  await press("Delete account");
  expect(screen.getByText(/erases your 1 visit and 0 photos/)).toBeOnTheScreen();
}

const seconds = (daysAgo: number) => Math.floor(Date.now() / 1000) - daysAgo * 24 * 60 * 60;

async function openDevices() {
  let devices = [
    { id: "a", model: "iPhone 17", lastUsedAt: seconds(0), isThis: true },
    { id: "b", model: "iPad Air", lastUsedAt: seconds(1), isThis: false },
    { id: "c", model: null, lastUsedAt: seconds(400), isThis: false },
  ];
  answers["GET /me/devices"] = () => Response.json({ devices });
  answers["DELETE /me/devices/b"] = () => {
    devices = devices.filter(({ id }) => id !== "b");
    return new Response(null, { status: 204 });
  };
  answers["POST /sign-out/others"] = () => {
    devices = devices.filter(({ isThis }) => isThis);
    return new Response(null, { status: 204 });
  };
  await signInWithApple();
  await openSettings();
  await act(async () => saveVisit({ place: { name: "Test Café", kind: "Coffee" }, score: 8 }));
  await press("Devices");
  await screen.findByText("iPhone 17");
  return jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
}

it("lists the devices signed in, and signs out one of them after a yes", async () => {
  const alert = await openDevices();
  expect(screen.getByText("This device")).toBeOnTheScreen();
  expect(asked.find(({ path }) => path === "/me/devices")?.model).toBe("iPhone 17");
  expect(screen.getByText("Last used yesterday")).toBeOnTheScreen();
  expect(screen.getByText("Unknown device")).toBeOnTheScreen();
  expect(screen.queryByRole("button", { name: "Sign out iPhone 17" })).toBeNull();
  await press("Sign out iPad Air");
  expect(alert.mock.lastCall?.[0]).toBe("Sign out iPad Air?");
  expect(asked.some(({ method }) => method === "DELETE")).toBe(false);
  await act(async () => alert.mock.lastCall?.[2]?.[1]?.onPress?.());
  await waitFor(() => expect(screen.queryByText("iPad Air")).toBeNull());
  expect(screen.getByText("Unknown device")).toBeOnTheScreen();
  // With one left, its own button is enough.
  expect(screen.queryByRole("button", { name: "Sign out all other devices" })).toBeNull();
});

it("signs out all the other devices at once, and leaves this one as it was", async () => {
  const alert = await openDevices();
  await press("Sign out all other devices");
  await act(async () => alert.mock.lastCall?.[2]?.[1]?.onPress?.());
  await waitFor(() => expect(screen.queryByText("Unknown device")).toBeNull());
  expect(screen.getByText("iPhone 17")).toBeOnTheScreen();
  expect(asked.find(({ path }) => path === "/sign-out/others")?.key).toBe("Bearer secret-key");
  expect(readAccount()).toBeDefined();
  expect(db.getAllSync("SELECT id FROM visits")).toHaveLength(1);
});

it("offers to try again when the devices can't be loaded", async () => {
  await signInWithApple();
  await openSettings();
  await press("Devices");
  expect(await screen.findByRole("button", { name: "Try again" })).toBeOnTheScreen();
  expect(screen.queryByText("Unknown device")).toBeNull();
});

it("deletes the account and the diary once Apple has confirmed it", async () => {
  await openDeleting();
  answers["POST /me/delete"] = () => new Response(null, { status: 204 });
  jest
    .mocked(Apple.signInAsync)
    .mockResolvedValue({ identityToken: "again", authorizationCode: "fresh" } as never);
  await press("Delete everything");
  await waitFor(() => expect(readAccount()).toBeUndefined());
  expect(asked.find(({ path }) => path === "/me/delete")).toMatchObject({
    body: { provider: "apple", token: "again", appleCode: "fresh" },
    key: "Bearer secret-key",
  });
  for (const table of ["visits", "places", "unsent", "account_here"]) {
    expect(db.getAllSync(`SELECT * FROM ${table}`)).toEqual([]);
  }
  expect(await screen.findByText("Your diary is only on this phone.")).toBeOnTheScreen();
  expect(screen).toHavePathname("/profile");
  expect(screen.queryByText("Delete your account?")).toBeNull();
});

it("deletes nothing when someone changes their mind, or there's no signal", async () => {
  await openDeleting();
  await press("Cancel");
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

it("deletes nothing until someone has proved who they are, and says where to turn", async () => {
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  await openDeleting();
  jest.mocked(Apple.signInAsync).mockRejectedValueOnce(new Error("Apple is down"));
  await press("Delete everything");
  expect(await screen.findByText(/^Apple couldn’t confirm it’s you.*Contact us/)).toBeOnTheScreen();
  expect(asked.some(({ path }) => path === "/me/delete")).toBe(false);

  answers["POST /me/delete"] = () => Response.json({ error: "not_yours" }, { status: 403 });
  await press("Delete everything");
  expect(await screen.findByText(/isn’t the one this account uses/)).toBeOnTheScreen();
  expect(readAccount()).toBeDefined();
  expect(db.getAllSync("SELECT note FROM visits")).toEqual([{ note: "Mine" }]);
});

it("finishes erasing when the answer to deleting was lost", async () => {
  jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  await openDeleting();
  // The account goes, but nobody hears of it.
  answers["POST /me/delete"] = () => {
    const gone = () =>
      Response.json({ error: "signed_out", why: "account_deleted" }, { status: 401 });
    for (const path of ["POST /me/delete", "GET /me", "GET /diary/changes?since=0"]) {
      answers[path] = gone;
    }
    throw new Error("the connection was lost");
  };
  await press("Delete everything");
  expect(await screen.findByText(/There’s no connection/)).toBeOnTheScreen();
  expect(db.getAllSync("SELECT id FROM visits")).toHaveLength(1);

  await press("Delete everything");
  await waitFor(() => expect(screen).toHavePathname("/profile"));
  expect(readAccount()).toBeUndefined();
  for (const table of ["visits", "places", "photos", "unsent", "account_here"]) {
    expect(db.getAllSync(`SELECT * FROM ${table}`)).toEqual([]);
  }
  const photos = new Directory(Paths.document, "photos");
  expect(photos.exists ? photos.list() : []).toEqual([]);
});

it("keeps the diary when deleting is only answered with signed out", async () => {
  await openDeleting();
  answers["POST /me/delete"] = () => Response.json({ error: "signed_out" }, { status: 401 });
  await press("Delete everything");
  await waitFor(() => expect(readAccount()).toBeUndefined());
  expect(db.getAllSync("SELECT note FROM visits")).toEqual([{ note: "Mine" }]);
});

it("waits longer for the account to be deleted than for other answers", async () => {
  const timer = jest.spyOn(globalThis, "setTimeout");
  await call("POST", "/me/delete", {}).catch(() => undefined);
  await call("GET", "/me").catch(() => undefined);
  const waits = timer.mock.calls.map(([, wait]) => wait);
  expect(waits).toEqual(expect.arrayContaining([90_000, 20_000]));
  timer.mockRestore();
});

it("asks before adding a diary from one account to another", async () => {
  await signInWithApple();
  await waitFor(() => expect(readAccount()).toBeDefined());
  await act(async () => saveVisit({ place: { name: "Test Café", kind: "Coffee" }, score: 8 }));
  await act(sync);
  // The server signs the phone out, so the diary stays, and someone else signs in.
  await act(forgetAccount);
  profile = { ...profile, id: "p2", name: "Priya" };
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  const sent = () => asked.filter(({ path }) => path === "/diary/changes").length;
  const before = sent();
  await signInWithApple();
  await waitFor(() => expect(alert).toHaveBeenCalledTimes(1));
  expect(alert.mock.lastCall?.[0]).toBe("Add this phone’s diary?");
  expect(readAccount()).toBeUndefined();

  await act(async () => alert.mock.lastCall?.[2]?.[0]?.onPress?.());
  expect(readAccount()).toBeUndefined();
  expect(asked.at(-1)).toMatchObject({ path: "/sign-out", key: "Bearer secret-key" });
  expect(screen).toHavePathname("/sign-in");
  expect(sent()).toBe(before);
  expect(db.getAllSync("SELECT id FROM visits")).toHaveLength(1);

  await press("Sign in with Apple");
  await waitFor(() => expect(alert).toHaveBeenCalledTimes(2));
  await act(async () => alert.mock.lastCall?.[2]?.[1]?.onPress?.());
  await waitFor(() => expect(sent()).toBe(before + 1));
  expect(readAccount()?.profile.id).toBe("p2");
});

it("doesn't ask when the same account signs in again, or the phone is empty", async () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  await signInWithApple();
  await waitFor(() => expect(readAccount()).toBeDefined());
  await act(async () => saveVisit({ place: { name: "Test Café", kind: "Coffee" }, score: 8 }));
  await act(sync);
  await act(forgetAccount);
  await signInWithApple();
  await waitFor(() => expect(readAccount()).toBeDefined());
  await act(signOutAndClear);
  profile = { ...profile, id: "p2" };
  await signInWithApple();
  await waitFor(() => expect(readAccount()?.profile.id).toBe("p2"));
  expect(alert).not.toHaveBeenCalled();
});

it("asks Google to confirm for an account that opens with Google", async () => {
  profile.signIns = ["google"];
  jest.mocked(AuthRequest).mockImplementation(
    () =>
      ({
        promptAsync: async () => ({ type: "success", params: { code: "google-code" } }),
      }) as never,
  );
  jest.mocked(exchangeCodeAsync).mockResolvedValue({ idToken: "google-token" } as never);
  await openDeleting();
  expect(screen.getByText(/Google will ask you to confirm\./)).toBeOnTheScreen();
  answers["POST /me/delete"] = () => new Response(null, { status: 204 });
  await press("Delete everything");
  await waitFor(() => expect(readAccount()).toBeUndefined());
  expect(asked.find(({ path }) => path === "/me/delete")?.body).toEqual({
    provider: "google",
    token: "google-token",
  });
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

it("shows the version and the credits, even without an account", async () => {
  // The router's test kit leaves the version out of the app's settings.
  Constants.expoConfig!.version = "1.2.3";
  await renderRouter("./src/app", { initialUrl: "/settings" });
  expect(screen.getByText("1.2.3")).toBeOnTheScreen();
  await press("Map and data credits");
  expect(screen).toHavePathname("/credits");
});

it("sends us a message without an account, and keeps the words until it has gone", async () => {
  Constants.expoConfig!.version = "1.2.3";
  let isDown = true;
  answers["POST /contact"] = () =>
    isDown
      ? Response.json({ error: "not_sent" }, { status: 502 })
      : new Response(null, { status: 204 });
  await renderRouter("./src/app", { initialUrl: "/settings" });
  await press("Contact us");
  const button = () => screen.getByRole("button", { name: "Send message" });
  await fireEvent.changeText(screen.getByLabelText("Message"), "The map stays grey.");
  expect(button()).toBeDisabled();
  await fireEvent.changeText(screen.getByLabelText("Your email"), "alex@example");
  expect(button()).toBeDisabled();
  await fireEvent.changeText(screen.getByLabelText("Your email"), " alex@example.com ");
  await press("Send message");
  expect(await screen.findByText(/Your message is still here/)).toBeOnTheScreen();
  expect(screen.getByLabelText("Message")).toHaveProp("value", "The map stays grey.");
  isDown = false;
  await press("Send message");
  expect(await screen.findByText(/We’ll reply to alex@example.com/)).toBeOnTheScreen();
  expect(asked.at(-1)).toMatchObject({
    path: "/contact",
    body: { message: "The map stays grey.", email: "alex@example.com", version: "1.2.3" },
  });
  await press("Done");
  expect(screen).toHavePathname("/settings");
});

it("opens the privacy policy, even without an account", async () => {
  const leave = jest.spyOn(Linking, "openURL");
  await renderRouter("./src/app", { initialUrl: "/settings" });
  await press("Privacy policy");
  expect(openBrowserAsync).toHaveBeenLastCalledWith(`${serverAddress}/privacy`, expect.anything());
  expect(leave).not.toHaveBeenCalled();
  leave.mockRestore();
});

it("opens where the map and the data come from, and says so if it can't", async () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  await renderRouter("./src/app", { initialUrl: "/credits" });
  jest.mocked(openBrowserAsync).mockRejectedValueOnce(new Error("no page"));
  await fireEvent.press(screen.getAllByRole("link")[0]!);
  expect(openBrowserAsync).toHaveBeenLastCalledWith(
    expect.stringMatching(/^https:/),
    expect.anything(),
  );
  await waitFor(() =>
    expect(alert).toHaveBeenCalledWith(
      "That didn’t work",
      "The page couldn’t be opened. Try again in a while.",
    ),
  );
  alert.mockRestore();
});

it("remembers the look someone chose, and gives it to what the phone draws", async () => {
  const phoneDraws = jest.spyOn(Appearance, "setColorScheme");
  await renderRouter("./src/app", { initialUrl: "/settings" });
  const dark = () => screen.getByRole("switch", { name: "Dark mode" });
  expect(dark()).toHaveProp("value", true);
  await fireEvent(dark(), "valueChange", false);
  expect(readSetting("look")).toBe("light");
  expect(phoneDraws).toHaveBeenLastCalledWith("light");
  await fireEvent(dark(), "valueChange", true);
  expect(readSetting("look")).toBe("dark");
  expect(phoneDraws).toHaveBeenLastCalledWith("dark");
});
