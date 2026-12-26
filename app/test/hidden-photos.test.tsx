import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import * as Apple from "expo-apple-authentication";
import { renderRouter } from "expo-router/testing-library";
import { type HiddenPhoto, signIn } from "../src/account";
import { signOutAndClear } from "../src/sync";

const words =
  "This photo can’t be shared because it may contain nudity. If we got this wrong, you can ask us to look again.";
let face: HiddenPhoto | null | undefined;
let hidden: (HiddenPhoto & { photo: string })[] | undefined;
let sent: { method?: string; path: string; body?: string }[];

beforeEach(() => {
  face = undefined;
  hidden = undefined;
  sent = [];
  const place = { name: "Tile Street", kind: "Restaurant", overtureId: "t" };
  const photos = ["p.jpg", "q.jpg"];
  const body = { place, visitedOn: "2026-12-01", score: 8, dishes: [], photos };
  const people = ["alex", "sam"].map((id) => ({ id, name: id, photo: null, joined: true }));
  const list = { id: "us", name: "Us", audience: "people", ownerId: "alex", news: 0, people };
  const said = { addedAt: 5, kind: "visit", body, comments: [], reactions: [] };
  const profile = () => ({
    id: "alex",
    name: "Alex",
    photo: "abc",
    photoHidden: face,
    signIns: ["apple"],
  });
  const answers: Record<string, () => unknown> = {
    "/sign-in/code": () => ({ code: "one-time" }),
    "/sign-in": () => ({ key: "secret-key", profile: profile() }),
    "/me": profile,
    "/lists": () => ({ lists: [list], invitations: [] }),
    "/lists/us/entries": () => ({
      entries: [
        { id: "a", personId: "alex", hiddenPhotos: hidden, ...said },
        { id: "s", personId: "sam", ...said },
      ],
      more: false,
      asOf: 900,
    }),
  };
  jest.spyOn(globalThis, "fetch").mockImplementation(async (address, init) => {
    const path = String(address).replace(/^https:\/\/[^/]+/, "");
    if (path === "/contact" || path.startsWith("/photo-checks/")) {
      sent.push({ method: init?.method, path, body: init?.body as string | undefined });
      if (path !== "/contact") {
        if (face) face = { ...face, asked: true };
        hidden = hidden?.map((one) => ({ ...one, asked: true }));
      }
      return new Response(null, { status: 204 });
    }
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

const askAboutIt = async () => {
  await fireEvent.press(await screen.findByRole("button", { name: "Ask us to look again" }));
  // They see what is sent, and can add to it.
  expect(await screen.findByLabelText("Message")).toHaveProp(
    "value",
    "Please look at my photo again.\n\nPhoto: f00d",
  );
  await fireEvent.changeText(screen.getByLabelText("Your email"), "alex@example.com");
  await fireEvent.press(screen.getByRole("button", { name: "Send message" }));
  await waitFor(() => expect(sent).toHaveLength(2));
  expect(sent[0]).toMatchObject({ path: "/contact", body: expect.stringContaining("f00d") });
  expect(sent[1]).toMatchObject({ method: "PUT", path: "/photo-checks/f00d/asked" });
  await fireEvent.press(await screen.findByRole("button", { name: "Done" }));
  expect(await screen.findByText("You’ve asked us to look again.")).toBeOnTheScreen();
  expect(screen.queryByRole("button", { name: "Ask us to look again" })).toBeNull();
};

it("tells someone beside their photo that it was hidden, and lets them ask us to look again", async () => {
  hidden = [{ id: "f00d", photo: "q.jpg", why: "flagged", asked: false }];
  await open(place);
  expect(await screen.findAllByText(words)).toHaveLength(1);
  expect(screen.getByLabelText("Photo 2")).toBeOnTheScreen();
  await askAboutIt();
});

it("says the same beside their own photo", async () => {
  await act(async () => void (await signIn("apple")));
  // Checked after they signed in.
  face = { id: "f00d", why: "flagged", asked: false };
  await renderRouter("./src/app", { initialUrl: "/name" });
  expect(await screen.findByText(words)).toBeOnTheScreen();
  await askAboutIt();
});

it.each([
  ["waiting", "This photo is being checked. Other people can’t see it yet."],
  ["failed", "We couldn’t check this photo, so other people can’t see it. Try adding it again."],
] as const)("says that a photo is %s, with nothing to ask us", async (why, said) => {
  hidden = [{ id: "f00d", photo: "q.jpg", why, asked: false }];
  await open(place);
  expect(await screen.findAllByText(said)).toHaveLength(1);
  expect(screen.queryByText(words)).toBeNull();
  expect(screen.queryByRole("button", { name: "Ask us to look again" })).toBeNull();
});

it("says nothing when no photo was hidden, or the server is older", async () => {
  await open(place);
  expect(await screen.findByLabelText("Photo 1 from your visit")).toBeOnTheScreen();
  expect(screen.queryByText(words)).toBeNull();
});
