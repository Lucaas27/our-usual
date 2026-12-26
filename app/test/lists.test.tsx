import { act, renderHook, waitFor } from "@testing-library/react-native";
import * as Apple from "expo-apple-authentication";
import { readAccount, signIn } from "../src/account";
import { db } from "../src/db";
import {
  acceptInvitation,
  askToJoin,
  comment,
  entryPhoto,
  facePhoto,
  joinByLink,
  lookAtLink,
  makeLink,
  markSeen,
  peopleYouKnow,
  react,
  readLists,
  refreshListContent,
  refreshLists,
  saveList,
  useListContent,
  useLists,
} from "../src/lists";
import { signOutAndClear } from "../src/sync";

/** A stand-in for our server. Each answer is worked out when it is asked for. */
let answers: Record<string, () => Response | Promise<Response>>;
let asked: { method: string; path: string; body: unknown }[];
const done = () => new Response(null, { status: 204 });
const member = (id: string, name: string | null, joined = true) => ({
  id,
  name,
  photo: null,
  joined,
});
const us = {
  id: "us",
  name: "Us",
  audience: "people",
  ownerId: "alex",
  news: 3,
  people: [member("alex", "Alex"), member("sam", "Sam")],
};
const place = { name: "Noodle Arch", kind: "Restaurant" };
const entry = (id: string, more: object = {}) => ({
  id,
  personId: "sam",
  addedAt: 5,
  kind: "visit",
  body: { place, visitedOn: "2026-12-20", score: 8, dishes: ["Miso"], photos: ["p.jpg"] },
  comments: [],
  reactions: [],
  ...more,
});

beforeEach(async () => {
  asked = [];
  answers = {
    "POST /sign-in/code": () => Response.json({ code: "one-time" }),
    "POST /sign-in": () =>
      Response.json({
        key: "secret-key",
        profile: { id: "alex", name: "Alex", photo: null, signIns: ["apple"] },
      }),
    "POST /sign-out": done,
    "GET /lists": () => Response.json({ lists: [us], invitations: [] }),
  };
  jest.spyOn(globalThis, "fetch").mockImplementation(async (address, options) => {
    const path = String(address).replace(/^https:\/\/[^/]+/, "");
    const method = options?.method ?? "GET";
    asked.push({ method, path, body: options?.body && JSON.parse(String(options.body)) });
    const answer = answers[`${method} ${path}`];
    if (!answer) throw new Error("no signal");
    return answer();
  });
  jest.mocked(Apple.signInAsync).mockResolvedValue({ identityToken: "token" } as never);
  await act(async () => void (await signIn("apple")));
});
afterEach(async () => {
  await act(signOutAndClear);
  jest.restoreAllMocks();
});

const kept = () => db.getAllSync<{ path: string }>("SELECT path FROM answers ORDER BY path");

it("keeps the last answer for when there's no signal", async () => {
  const { result } = await renderHook(useLists);
  expect(result.current.lists).toEqual([]);
  await act(refreshLists);
  expect(result.current.lists[0]).toMatchObject({ name: "Us", news: 3 });
  delete answers["GET /lists"];
  await expect(refreshLists()).rejects.toThrow(/no connection/);
  expect(result.current.lists).toHaveLength(1);
  expect(kept()).toEqual([{ path: "/lists" }]);
});

it("leaves nothing for the next person, even if an answer comes late", async () => {
  await act(refreshLists);
  let answer: (response: Response) => void = () => undefined;
  answers["GET /lists"] = () => new Promise<Response>((resolve) => (answer = resolve));
  const late = refreshLists();
  await act(signOutAndClear);
  expect(readLists().lists).toEqual([]);
  answer(Response.json({ lists: [us], invitations: [] }));
  await expect(late).rejects.toThrow(/signed out/);
  expect(readLists().lists).toEqual([]);
  expect(kept()).toEqual([]);
});

it("forgets what was in a list that is gone", async () => {
  answers["GET /lists/us/entries"] = () =>
    Response.json({ entries: [entry("a")], more: false, asOf: 9 });
  await act(refreshLists);
  await act(() => refreshListContent("us"));
  expect(kept()).toHaveLength(2);
  answers["GET /lists"] = () => Response.json({ lists: [], invitations: [] });
  await act(refreshLists);
  expect(kept()).toEqual([{ path: "/lists" }]);
});

it("drops the others' visits from a list that its owner keeps to themselves", async () => {
  answers["GET /lists/us/entries"] = () =>
    Response.json({
      entries: [entry("a", { personId: "alex" }), entry("b")],
      more: false,
      asOf: 9,
    });
  await act(refreshLists);
  await act(() => refreshListContent("us"));
  const { result } = await renderHook(() => useListContent("us"));
  expect(result.current?.entries.map(({ id }) => id)).toEqual(["a", "b"]);
  answers["GET /lists"] = () =>
    Response.json({ lists: [{ ...us, audience: "me" }], invitations: [] });
  await act(refreshLists);
  expect(result.current).toMatchObject({ entries: [{ id: "a" }], asOf: 9 });
});

it("saves a list, then shows it as the server has it", async () => {
  answers["PUT /lists/us"] = done;
  await act(() => saveList({ id: "us", name: "Us", audience: "people" }));
  expect(asked.at(-2)).toMatchObject({ method: "PUT", body: { name: "Us", audience: "people" } });
  expect(readLists().lists[0]?.people.map(({ name }) => name)).toEqual(["Alex", "Sam"]);
});

it("offers only people from other lists, once each, who aren't in this one", async () => {
  const lisbon = {
    ...us,
    id: "lisbon",
    people: [
      member("alex", "Alex"),
      member("tom", "Tom"),
      member("mina", null),
      member("jo", "Jo", false),
    ],
  };
  const more = { ...lisbon, id: "more", people: [member("tom", "Tom"), member("sam", "Sam")] };
  answers["GET /lists"] = () => Response.json({ lists: [us, lisbon, more], invitations: [] });
  await act(refreshLists);
  expect(peopleYouKnow("us").map(({ name }) => name)).toEqual(["Someone", "Tom"]);
  expect(peopleYouKnow("new").map(({ name }) => name)).toEqual(["Sam", "Someone", "Tom"]);
  answers["PUT /lists/us/people/tom"] = done;
  await act(() => askToJoin("us", "tom"));
  answers["POST /lists/us/join"] = done;
  await act(() => acceptInvitation("us", false));
});

it("keeps the code of a link out of what a preview would ask for", async () => {
  answers["POST /lists/us/links"] = () => Response.json({ code: "abc" });
  expect(new URL(await makeLink("us"))).toMatchObject({ pathname: "/join", hash: "#abc" });
});

it("shows who a link is from before signing in, and joins after", async () => {
  answers["POST /invitations/look"] = () => Response.json({ name: "Us", from: null });
  answers["POST /invitations/join"] = () => Response.json({ id: "us" });
  expect(await joinByLink("abc", false)).toBe("us");
  await act(signOutAndClear);
  expect(await lookAtLink("abc")).toEqual({ name: "Us", from: "Someone", isPublic: false });
  await expect(joinByLink("abc", false)).rejects.toThrow(/Sign in/);
  answers["POST /invitations/look"] = () =>
    Response.json({ error: "no_invitation" }, { status: 404 });
  await expect(lookAtLink("abc")).rejects.toThrow(/Ask for a new one/);
});

it("reads a long list in pages, and passes over what it can't read", async () => {
  const want = { ...entry("name:café/bar"), kind: "want", body: { place } };
  const bad = [
    entry("b", { body: { place } }),
    entry("c", { body: null }),
    entry("d", { kind: "song" }),
    entry("e", { body: { ...entry("e").body, photos: ["../secret"] } }),
  ];
  answers["GET /lists/us/entries"] = () =>
    Response.json({ entries: [...bad, want], more: true, asOf: 9 });
  answers["GET /lists/us/entries?person=sam&after=name%3Acaf%C3%A9%2Fbar"] = () =>
    Response.json({
      entries: [
        entry("z", {
          reactions: [
            { personId: "alex", reaction: "fire", at: 6 },
            { personId: "alex", reaction: "from-the-future", at: 6 },
          ],
        }),
      ],
      more: false,
      asOf: 12,
    });
  const { result } = await renderHook(() => useListContent("us"));
  expect(result.current).toBeUndefined();
  await act(() => refreshListContent("us"));
  expect(result.current?.asOf).toBe(9);
  const [first, second, ...rest] = result.current!.entries;
  expect(rest).toEqual([]);
  expect(first).toMatchObject({ id: want.id, place });
  expect(first?.visit).toBeUndefined();
  expect(second?.visit).toMatchObject({ score: 8, dishes: ["Miso"] });
  expect(second?.reactions).toEqual([{ personId: "alex", reaction: "fire", at: 6 }]);
});

it("comments, reacts and marks a list as seen", async () => {
  answers["GET /lists/us/entries"] = () => Response.json({ entries: [], more: false, asOf: 9 });
  const at = { listId: "us", personId: "sam", id: "name:a/b" };
  const path = "/lists/us/people/sam/entries/name%3Aa%2Fb";
  answers[`PUT ${path}/comments/c1`] = done;
  answers[`PUT ${path}/reactions/yum`] = done;
  answers[`DELETE ${path}/reactions/yum`] = done;
  answers["PUT /lists/us/seen"] = done;
  await act(() => comment(at, "c1", "Told you!"));
  await act(() => react(at, "yum", true));
  await act(() => react(at, "yum", false));
  await act(() => markSeen("us", 9));
  const changes = asked.filter(
    ({ method, path: to }) => method !== "GET" && to.startsWith("/lists"),
  );
  expect(changes.map(({ body }) => body)).toEqual([
    { words: "Told you!" },
    undefined,
    undefined,
    { at: 9 },
  ]);
});

it("sends the key only with photos from our own server", async () => {
  await waitFor(() => expect(readAccount()).toBeDefined());
  const face = facePhoto({ id: "sam", photo: "v1" });
  expect(face?.uri).toMatch(/^https:\/\/tastediary[^/]*\/people\/sam\/photo\?v=v1$/);
  expect(face?.headers.Authorization).toBe("Bearer secret-key");
  expect(facePhoto({ id: "sam", photo: null })).toBeUndefined();
  expect(entryPhoto({ listId: "us", personId: "sam", id: "a" }, "p.jpg").uri).toMatch(
    /\/lists\/us\/people\/sam\/visits\/a\/photos\/p\.jpg$/,
  );
});
