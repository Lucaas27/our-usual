import { act, screen } from "@testing-library/react-native";
import * as Apple from "expo-apple-authentication";
import { renderRouter } from "expo-router/testing-library";
import { signIn } from "../src/account";
import { signOutAndClear, sync } from "../src/sync";

let answer: () => Response;
const noSignal = () => {
  throw new Error("no signal");
};

beforeEach(async () => {
  answer = noSignal;
  jest.spyOn(globalThis, "fetch").mockImplementation(async (address) => {
    const path = String(address).replace(/^https:\/\/[^/]+/, "");
    const profile = { id: "p1", name: "Sam", photo: null, signIns: ["apple"] };
    if (path === "/sign-in/code") return Response.json({ code: "one-time" });
    if (path === "/sign-in") return Response.json({ key: "secret-key", profile });
    if (path === "/sign-out") return new Response(null, { status: 204 });
    return answer();
  });
  jest.mocked(Apple.signInAsync).mockResolvedValue({ identityToken: "apple-token" } as never);
  await signIn("apple");
});

afterEach(async () => {
  await act(signOutAndClear);
  jest.restoreAllMocks();
});

const open = () => renderRouter("./src/app", { initialUrl: "/welcome" });

it("says there's no connection only when there is none", async () => {
  await open();
  await act(() => sync());
  expect(screen.getByText(/^There’s no connection/)).toBeOnTheScreen();
  answer = () => Response.json({ error: "broken" }, { status: 500 });
  await act(() => sync());
  expect(screen.getByText(/^Something went wrong on our side/)).toBeOnTheScreen();
});

it("doesn't call an account empty before it has been read to its end", async () => {
  let arrive = () => undefined as void;
  const slow = new Promise<void>((resolve) => {
    arrive = resolve;
  });
  const visit = (id: string) => ({
    id,
    kind: "visit",
    changedAt: 1,
    body: {
      place: { id: "p", name: "Test Café", kind: "Coffee", createdAt: "2026-01-01" },
      visitedOn: "2026-01-02",
      score: 8,
      dishes: [],
      people: [],
      photos: [`${id}.jpg`],
      createdAt: "2026-01-02",
    },
  });
  jest.mocked(globalThis.fetch).mockImplementation(async (address) => {
    if (String(address).includes("/photos/")) {
      return Response.json({ error: "not_here_yet" }, { status: 404 });
    }
    const since = Number(/since=(\d)/.exec(String(address))?.[1] ?? NaN);
    if (Number.isNaN(since)) return noSignal();
    if (since === 1) await slow;
    const changes = since < 2 ? [visit(`v${since + 1}`)] : [];
    return Response.json({ changes, next: Math.min(2, since + 1), more: since === 0 });
  });
  await open();
  let done: Promise<void> | undefined;
  await act(async () => {
    done = sync();
    for (let turn = 0; turn < 20; turn += 1) await Promise.resolve();
  });
  // The first page is here, and nobody knows yet how many more there are.
  expect(screen.getByText("Bringing your diary back…")).toBeOnTheScreen();
  await act(async () => {
    arrive();
    await done;
  });
  expect(screen.getByText(/^All 2 visits are here\. Your photos are still/)).toBeOnTheScreen();
});
