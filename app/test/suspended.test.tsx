import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import * as Apple from "expo-apple-authentication";
import { renderRouter } from "expo-router/testing-library";
import { Alert } from "react-native";
import { refreshAccount, signIn } from "../src/account";
import { readStatus } from "../src/outbox";
import { saveVisit } from "../src/places";
import { signOutAndClear, sync } from "../src/sync";

let suspended: "suspended" | "banned" | null;

beforeEach(async () => {
  suspended = null;
  jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  jest.spyOn(globalThis, "fetch").mockImplementation(async (address, options) => {
    const path = String(address).replace(/^https:\/\/[^/]+/, "");
    const method = options?.method ?? "GET";
    const profile = { id: "p1", name: "Sam", photo: null, signIns: ["apple"], suspended };
    if (path === "/sign-in/code") return Response.json({ code: "one-time" });
    if (path === "/sign-in") return Response.json({ key: "secret-key", profile });
    if (path === "/me" && method === "GET") return Response.json(profile);
    if (path === "/lists" && method === "GET") {
      return Response.json({ lists: [], invitations: [] });
    }
    if (path.startsWith("/diary/changes") && method === "GET") {
      return Response.json({ changes: [], next: 0, more: false });
    }
    if (path === "/sign-out" || path.startsWith("/diary/")) {
      return new Response(null, { status: 204 });
    }
    return Response.json({ error: "suspended" }, { status: 403 });
  });
  jest.mocked(Apple.signInAsync).mockResolvedValue({ identityToken: "token" } as never);
  await act(async () => void (await signIn("apple")));
});
afterEach(async () => {
  await act(signOutAndClear);
  jest.restoreAllMocks();
});

const open = (initialUrl: string) => renderRouter("./src/app", { initialUrl });
const ok = () => act(async () => jest.mocked(Alert.alert).mock.lastCall?.[2]?.[0]?.onPress?.());
const told = () => jest.mocked(Alert.alert).mock.calls.map(([title]) => title);

it("tells someone once that they are suspended, and keeps it in their profile", async () => {
  await open("/profile");
  await waitFor(() => expect(screen.getByText("Sam")).toBeOnTheScreen());
  expect(told()).toEqual([]);
  suspended = "suspended";
  await act(() => refreshAccount());
  await act(() => refreshAccount());
  expect(told()).toEqual(["Your account is suspended"]);
  expect(screen.getByRole("header", { name: "Your account is suspended" })).toBeOnTheScreen();

  await ok();
  suspended = "banned";
  await act(() => refreshAccount());
  expect(told()).toEqual(["Your account is suspended", "You’re banned from sharing"]);

  suspended = null;
  await act(() => refreshAccount());
  expect(screen.queryByRole("header", { name: /suspended|banned/ })).toBeNull();
});

it("says why something can't be shared, and still saves the diary", async () => {
  await open("/share/new");
  suspended = "suspended";
  await fireEvent.changeText(screen.getByLabelText(/name/i), "Pubs");
  await fireEvent.press(screen.getByRole("button", { name: /^(Make|Create|Save)/ }));
  expect(
    await screen.findByText("Your account can’t share at the moment. Your profile says why."),
  ).toBeOnTheScreen();
  await waitFor(() => expect(told()).toEqual(["Your account is suspended"]));

  await act(async () => saveVisit({ place: { name: "Test Café", kind: "Coffee" }, score: 8 }));
  await act(() => sync());
  expect(readStatus().unsent).toBe(0);
});
