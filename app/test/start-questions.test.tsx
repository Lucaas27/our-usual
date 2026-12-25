import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import * as Apple from "expo-apple-authentication";
import Constants from "expo-constants";
import { File, Paths } from "expo-file-system";
import { renderRouter } from "expo-router/testing-library";
import { Alert } from "react-native";
import { type Profile, readAccount, signIn } from "../src/account";
import { readDraft, saveDraft } from "../src/draft";
import { describeError } from "../src/last-error";
import { saveSetting } from "../src/settings";
import { signOutAndClear, sync } from "../src/sync";

const version = "2026-12-25";
const rules = { version, isNew: false };
let profile: Profile;
/** What the server says to `/me`. */
let me: () => Response | Promise<Response>;
let alert: jest.SpyInstance<void, Parameters<typeof Alert.alert>>;

beforeEach(async () => {
  Constants.expoConfig!.version = "1.30.0";
  saveSetting("sign-in-offered", "yes");
  profile = { id: "p1", name: "Sam", photo: null, signIns: ["apple"], rules: null };
  me = () => Response.json(profile);
  alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  jest.spyOn(globalThis, "fetch").mockImplementation(async (address, options) => {
    const path = String(address).replace(/^https:\/\/[^/]+/, "");
    if (path === "/sign-in/code") return Response.json({ code: "one-time" });
    if (path === "/sign-in") return Response.json({ key: "secret-key", profile });
    if (path === "/me") return me();
    if (path === "/me/rules") {
      profile = { ...profile, rules: null };
      return Response.json(profile);
    }
    if (path === "/lists") return Response.json({ lists: [], invitations: [] });
    if (path.startsWith("/diary/changes") && options?.method !== "POST") {
      return Response.json({ changes: [], next: 0, more: false });
    }
    return new Response(null, { status: 204 });
  });
  jest.mocked(Apple.signInAsync).mockResolvedValue({ identityToken: "token" } as never);
  await act(async () => void (await signIn("apple")));
});
afterEach(async () => {
  await act(signOutAndClear);
  jest.restoreAllMocks();
});

const start = () => renderRouter("./src/app", { initialUrl: "/" });
const press = async (name: string) => fireEvent.press(await screen.findByRole("button", { name }));
const titles = () => alert.mock.calls.map(([title]) => title);
const answer = (text: string) =>
  act(async () => alert.mock.lastCall?.[2]?.find((one) => one.text === text)?.onPress?.());
// The router's test kit stops the clock.
const settle = () => act(async () => void (await jest.advanceTimersByTimeAsync(50)));

const suspended = "Your account is suspended";
const wentWrong = "Something went wrong last time";
const carryOn = "Carry on with your visit?";
/** As if the app closed because of a mistake, in the middle of a visit. */
function closedBefore() {
  new File(Paths.cache, "last-error.txt").writeSync(describeError(new Error("Oh no")));
  saveDraft({
    start: {},
    choice: { step: "found", place: { name: "Test Café", kind: "Coffee" } },
    placeName: "Test Café",
    visit: {
      dishes: [],
      price: "",
      visitedOn: "2026-12-25",
      people: [],
      note: "Window seat",
      ticked: [],
      photos: [],
    },
  });
}

it("asks one thing at a time: the rules, a suspension, what went wrong, then the visit", async () => {
  closedBefore();
  profile = { ...profile, rules, suspended: "suspended" };
  await start();
  await waitFor(() => expect(screen).toHavePathname("/rules"));
  await settle();
  expect(titles()).toEqual([]);

  await fireEvent.press(screen.getByRole("checkbox", { name: "I’m 13 or over" }));
  await press("Accept the rules");
  await waitFor(() => expect(titles()).toEqual([suspended]));
  expect(screen).toHavePathname("/");
  await settle();
  expect(titles()).toEqual([suspended]);

  await answer("OK");
  expect(titles()).toEqual([suspended, wentWrong]);
  await answer("Yes");
  expect(screen).toHavePathname("/contact");
  await settle();
  expect(titles()).toEqual([suspended, wentWrong]);

  await press("Back");
  await waitFor(() => expect(titles()).toEqual([suspended, wentWrong, carryOn]));
  await answer("Carry on");
  expect(screen).toHavePathname("/log");
  expect(screen.getByLabelText("Note for future me")).toHaveProp("value", "Window seat");
});

it("doesn't hold back the visit for long when the server is slow, nor cover it with the rules", async () => {
  closedBefore();
  new File(Paths.cache, "last-error.txt").delete();
  let arrive: (response: Response) => void = () => undefined;
  me = () => new Promise<Response>((done) => (arrive = done));
  await start();
  expect(titles()).toEqual([]);
  await act(async () => jest.advanceTimersByTime(2000));
  expect(titles()).toEqual([carryOn]);
  await answer("Carry on");
  expect(screen).toHavePathname("/log");
  await act(async () => arrive(Response.json({ ...profile, rules })));
  expect(readAccount()?.profile.rules).toEqual(rules);
  expect(screen).toHavePathname("/log");
});

it("says only that the account was deleted, and keeps what went wrong for the next start", async () => {
  await act(async () => sync());
  closedBefore();
  me = () => Response.json({ error: "signed_out", why: "account_deleted" }, { status: 401 });
  await start();
  await waitFor(() => expect(readAccount()).toBeUndefined());
  await settle();
  expect(titles()).toEqual(["Your account was deleted"]);
  expect(readDraft()).toBeUndefined();
  await screen.unmount();
  await start();
  expect(titles()).toEqual(["Your account was deleted", wentWrong]);
  await answer("No, thanks");
});

// Last, because a version stays too old until the app is opened again.
it("asks to update before anything else, and leaves the rest until that is closed", async () => {
  closedBefore();
  me = () => Response.json({ error: "too_old" }, { status: 426 });
  await start();
  await waitFor(() => expect(screen).toHavePathname("/update"));
  await settle();
  expect(titles()).toEqual([]);
  await press("Open my diary");
  await waitFor(() => expect(titles()).toEqual([wentWrong]));
  await answer("No, thanks");
  expect(titles()).toEqual([wentWrong, carryOn]);
});
