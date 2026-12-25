import { act, screen } from "@testing-library/react-native";
import * as Apple from "expo-apple-authentication";
import { renderRouter } from "expo-router/testing-library";
import { type PhotosWait, signIn } from "../src/account";
import { dateName, today } from "../src/places";
import { signOutAndClear } from "../src/sync";

const day = 24 * 60 * 60;
const now = Math.floor(Date.now() / 1000);
const until = now + 2 * day;
const untilName = dateName(today(new Date(until * 1000)));
let wait: PhotosWait | null;

beforeEach(() => {
  const place = { name: "Tile Street", kind: "Restaurant", overtureId: "t" };
  const body = { place, visitedOn: "2026-12-01", score: 8, dishes: [], photos: ["p.jpg"] };
  const people = ["alex", "sam"].map((id) => ({ id, name: id, photo: null, joined: true }));
  const list = { id: "us", name: "Us", audience: "public", ownerId: "alex", news: 0, people };
  const said = { addedAt: 5, kind: "visit", body, comments: [], reactions: [] };
  const answers: Record<string, () => unknown> = {
    "/sign-in/code": () => ({ code: "one-time" }),
    "/sign-in": () => ({
      key: "secret-key",
      profile: { id: "alex", name: "Alex", photo: "abc", photoWaits: wait, signIns: ["apple"] },
    }),
    "/lists": () => ({ lists: [list], invitations: [] }),
    "/lists/us/entries": () => ({
      entries: [
        { id: "a", personId: "alex", photosWait: wait ?? undefined, ...said },
        { id: "s", personId: "sam", ...said },
      ],
      more: false,
      asOf: 900,
    }),
  };
  jest.spyOn(globalThis, "fetch").mockImplementation(async (address) => {
    const path = String(address).replace(/^https:\/\/[^/]+/, "");
    if (path === "/sign-out") return new Response(null, { status: 204 });
    if (path === "/me/photo") return new Response(new Uint8Array([1]));
    const answer = answers[path];
    if (!answer) throw new Error("no signal");
    return Response.json(answer());
  });
  jest.mocked(Apple.signInAsync).mockResolvedValue({ identityToken: "token" } as never);
});
afterEach(async () => {
  await act(signOutAndClear);
  jest.restoreAllMocks();
});

const open = async (initialUrl: string) => {
  await act(async () => void (await signIn("apple")));
  await renderRouter("./src/app", { initialUrl });
};
const place = `/list/us/place/${encodeURIComponent("place:t")}`;

it.each([
  [{ why: "new", until } as const, `only people in this list see these photos until ${untilName}.`],
  [{ why: "reported" } as const, "only people in this list see its photos until we’ve looked"],
])("tells someone why others don't see their photos in a public list yet", async (why, words) => {
  wait = why;
  await open(place);
  // Under their own visit, and not under Sam's.
  expect(await screen.findAllByText(new RegExp(words))).toHaveLength(1);
});

it("says nothing once the days have passed, even without a new answer", async () => {
  wait = { why: "new", until: now - 1 };
  await open(place);
  expect(await screen.findByLabelText("Photo 1 from your visit")).toBeOnTheScreen();
  expect(screen.queryByText(/only people in this list/)).toBeNull();
});

it("says beside their own photo when it doesn't show in public lists yet", async () => {
  wait = { why: "new", until };
  await open("/name");
  expect(
    await screen.findByText(
      `Your account is new, so your photo shows in public lists from ${untilName}.`,
    ),
  ).toBeOnTheScreen();
});
