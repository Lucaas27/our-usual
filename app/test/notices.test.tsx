import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import * as Apple from "expo-apple-authentication";
import * as Notifications from "expo-notifications";
import { renderRouter } from "expo-router/testing-library";
import { readAccount, signIn } from "../src/account";
import { readWanted } from "../src/notices";
import { saveSetting } from "../src/settings";
import { signOutAndClear } from "../src/sync";

jest.mock("expo-crypto", () => jest.requireActual("node:crypto"));

const permission = (granted: boolean, canAskAgain = true) =>
  ({ granted, canAskAgain }) as Notifications.NotificationPermissionsStatus;
const allow = (granted: boolean, canAskAgain = true) =>
  jest
    .mocked(Notifications.getPermissionsAsync)
    .mockResolvedValue(permission(granted, canAskAgain));
const answerTo = (granted: boolean) =>
  jest.mocked(Notifications.requestPermissionsAsync).mockImplementation(async () => {
    allow(granted, false);
    return permission(granted, false);
  });
const tap = (data: object) =>
  jest.mocked(Notifications.useLastNotificationResponse).mockReturnValue({
    notification: { request: { identifier: "n1", content: { data } } },
  } as unknown as Notifications.NotificationResponse);

const alex = { id: "alex", name: "Alex", photo: null, joined: true };
const entry = {
  id: "v1",
  personId: "alex",
  kind: "visit",
  addedAt: 5,
  body: {
    place: { name: "Corner Cup", kind: "Coffee", overtureId: "corner" },
    visitedOn: "2026-12-01",
    score: 8,
    dishes: [],
    photos: [],
  },
  comments: [{ id: "c1", personId: "alex", words: "Hello there", at: 6 }],
  reactions: [],
};
let devices: unknown[];
let isDown: boolean;

beforeEach(async () => {
  devices = [];
  isDown = false;
  jest.clearAllMocks();
  allow(false);
  jest.mocked(Notifications.useLastNotificationResponse).mockReturnValue(null);
  const answers: Record<string, () => Response> = {
    "POST /sign-in/code": () => Response.json({ code: "one-time" }),
    "POST /sign-in": () =>
      Response.json({
        key: "key",
        profile: { id: "alex", name: "Alex", photo: null, signIns: [] },
      }),
    "POST /sign-out": () => new Response(null, { status: 204 }),
    "GET /lists": () =>
      Response.json({
        lists: [
          { id: "us", name: "Us", audience: "people", ownerId: "alex", news: 0, people: [alex] },
        ],
        invitations: [],
      }),
    "GET /lists/us/entries": () => Response.json({ entries: [entry], more: false, asOf: 900 }),
    "PUT /me/device": () => new Response(null, { status: 204 }),
  };
  jest.spyOn(globalThis, "fetch").mockImplementation(async (address, options) => {
    const path = String(address).replace(/^https:\/\/[^/]+/, "");
    const answer = answers[`${options?.method} ${path}`];
    if (!answer || (isDown && path === "/me/device")) throw new Error("no signal");
    if (path === "/me/device") devices.push(JSON.parse(String(options?.body)));
    return answer();
  });
  jest.spyOn(Apple, "signInAsync").mockResolvedValue({
    identityToken: "token",
    fullName: null,
  } as Apple.AppleAuthenticationCredential);
  await signIn("apple");
});
afterEach(async () => {
  if (readAccount()) await signOutAndClear();
  jest.restoreAllMocks();
});

const toggle = (name: string, on: boolean) =>
  fireEvent(screen.getByRole("switch", { name }), "valueChange", on);
const open = (initialUrl = "/notifications") => renderRouter("./src/app", { initialUrl });

it("asks the iPhone at the first switch, and tells the server what this phone wants", async () => {
  answerTo(true);
  await open("/settings");
  await fireEvent.press(screen.getByRole("button", { name: "Notifications" }));
  expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
  await toggle("Comments", true);
  await waitFor(() => expect(readWanted().comments).toBe(true));
  await toggle("Invitations", true);
  await waitFor(() => expect(devices).toHaveLength(2));
  expect(Notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
  expect(devices).toEqual([
    { token: "abc123", invitations: false, comments: true, reactions: false },
    { token: "abc123", invitations: true, comments: true, reactions: false },
  ]);
});

it.each(["{not json", "null", '{"comments":"yes"}'])(
  "shows everything off when what it kept is damaged: %s",
  async (damaged) => {
    await signIn("apple");
    saveSetting("notices", damaged);
    await open();
    for (const name of ["Invitations", "Comments", "Reactions"]) {
      expect(screen.getByRole("switch", { name })).toHaveProp("value", false);
    }
  },
);

it("leaves the switch off after a no, and says where to change it", async () => {
  answerTo(false);
  await open();
  await toggle("Reactions", true);
  expect(await screen.findByText(/off for TasteDiary in your iPhone/)).toBeOnTheScreen();
  expect(screen.getByRole("switch", { name: "Reactions" })).toHaveProp("value", false);
  expect(readWanted().reactions).toBe(false);
  expect(devices).toEqual([]);
});

it("puts the switch back when the server can't be reached", async () => {
  allow(true);
  isDown = true;
  await open();
  await toggle("Comments", true);
  expect(await screen.findByText(/There’s no connection/)).toBeOnTheScreen();
  expect(screen.getByRole("switch", { name: "Comments" })).toHaveProp("value", false);
  expect(readWanted().comments).toBe(false);
});

it("tells the server again at each start, and stops when someone signs out", async () => {
  allow(true);
  await open();
  await toggle("Comments", true);
  await waitFor(() => expect(devices).toHaveLength(1));
  await screen.unmount();
  await open("/settings");
  await waitFor(() => expect(devices).toHaveLength(2));
  await signOutAndClear();
  expect(readWanted().comments).toBe(false);
  expect(Notifications.unregisterForNotificationsAsync).toHaveBeenCalled();
  expect(Notifications.dismissAllNotificationsAsync).toHaveBeenCalled();
});

it("opens the visit a comment is about, with its comments showing", async () => {
  tap({ kind: "comments", list: "us", person: "alex", entry: "v1", isPublic: false });
  await open("/");
  expect(await screen.findByText("Hello there")).toBeOnTheScreen();
  expect(screen.getByRole("header", { name: "Corner Cup" })).toBeOnTheScreen();
  expect(Notifications.clearLastNotificationResponse).toHaveBeenCalled();
});

it("opens the lists for an invitation, and nothing for something it doesn't know", async () => {
  tap({ kind: "invitations", list: "us" });
  await open("/");
  await waitFor(() => expect(screen).toHavePathname("/lists"));
  await screen.unmount();
  tap({ list: 3 });
  await open("/");
  expect(screen).toHavePathname("/");
});
