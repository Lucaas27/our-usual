// Starts the real app and measures it from inside, for run.sh. It is never part of a build for
// people: only run.sh packs it, into a copy of the app on a simulated iPhone.
//
// Nothing in the app's own code is changed. This presses its buttons by finding them on the screen
// that React drew, and watches how long the screen stands still.
import { Linking, Settings } from "react-native";

const scenario = Settings.get("scenario") ?? "tour";
const launchedAt = Number(Settings.get("launchedAt"));
const codeAt = Date.now();

// See before.js.
const { drawing } = globalThis;
drawing.onDraw = () => {
  lastWork = performance.now();
};

// A screen that moves draws a frame every 17 milliseconds or less. Three missed in a row can be felt.
const still = 50;
let lastWork = performance.now();
/** How long the app's own code couldn't answer anything, each time that could be felt. */
let gaps = [];
let lastFrame = performance.now();
const frame = () => {
  const now = performance.now();
  if (now - lastFrame > still) {
    gaps.push(now - lastFrame);
    lastWork = now;
  }
  lastFrame = now;
  requestAnimationFrame(frame);
};
requestAnimationFrame(frame);
/** The same for the part of the phone that draws. Asking for this has to wait for its turn there. */
let waits = [];
/** Since when it hasn't answered. No step is over before it has, or the next would get the blame. */
let askedAt;
async function askToDraw() {
  askedAt = performance.now();
  await Linking.getInitialURL();
  const now = performance.now();
  if (now - askedAt > still) {
    waits.push(now - askedAt);
    lastWork = now;
  }
  askedAt = undefined;
  requestAnimationFrame(() => void askToDraw());
}
void askToDraw();

/** Starts counting again. */
function begin() {
  gaps = [];
  waits = [];
  drawing.commits = 0;
}
const counted = () => ({
  /** The longest time that the app stood still, and all of them together. */
  longest: whole(Math.max(0, ...gaps)),
  still: whole(gaps.reduce((sum, gap) => sum + gap, 0)),
  /** The longest time that nothing could be drawn. It includes some of the above. */
  undrawn: whole(Math.max(0, ...waits)),
});

/** Whether nothing has changed for a while, and the screen can draw. */
const isQuiet = (time) =>
  performance.now() - lastWork >= time &&
  (askedAt === undefined || performance.now() - askedAt <= still);

const wait = (time) => new Promise((resolve) => setTimeout(resolve, time));
const server = process.env.EXPO_PUBLIC_SERVER;
const tell = (result) =>
  fetch(`${server}/measured`, { method: "POST", body: JSON.stringify(result) }).catch(
    () => undefined,
  );
const whole = (time) => Math.round(time);

/** Does one thing, and waits until the screen has moved freely, with nothing new, for a while. */
async function measure(name, act, { quiet = 700 } = {}) {
  begin();
  const from = performance.now();
  lastWork = from;
  const extra = await act();
  const code = performance.now() - from;
  while (!isQuiet(quiet) && performance.now() - from < 90_000) await wait(20);
  await tell({
    name,
    scenario,
    /** Until nothing more changed. */
    settled: whole(lastWork - from),
    ...counted(),
    code: whole(code),
    commits: drawing.commits,
    ...extra,
  });
}

/** The first thing on screen, from the last one drawn, whose props are as asked. */
function find(matches) {
  const look = (fiber) => {
    for (let one = fiber; one; one = one.sibling) {
      const inside = look(one.child);
      if (inside) return inside;
      if (one.memoizedProps && matches(one.memoizedProps, one)) return one;
    }
    return undefined;
  };
  const found = look(drawing.root?.current);
  if (!found) throw new Error("Not on the screen");
  return found;
}
const press = (label) =>
  find((props) => props.accessibilityLabel === label && props.onPress).memoizedProps.onPress();
/** For a button that is named only by the words on it. */
function pressWords(words) {
  let fiber = find((props) => props.children === words);
  while (!fiber.memoizedProps?.onPress) fiber = fiber.return;
  fiber.memoizedProps.onPress();
}

async function tour() {
  const { router } = require("expo-router");
  const places = require("../../src/places");
  const { readAccount } = require("../../src/account");

  await measure("scroll the diary", async () => {
    const list = find(
      (_, { stateNode }) => stateNode?.scrollToLocation && stateNode.getScrollResponder,
    ).stateNode;
    for (let y = 0; y < 12_000; y += 600) {
      list.getScrollResponder().scrollTo({ y, animated: true });
      await wait(120);
    }
    list.getScrollResponder().scrollTo({ y: 0, animated: false });
  });
  await measure("open search", () => router.push("/search"));
  let typed = "";
  for (const letter of "ramen") {
    typed += letter;
    await measure(`type ${typed}`, () =>
      find(
        (props) => props.accessibilityLabel === "Search your diary" && props.onChangeText,
      ).memoizedProps.onChangeText(typed),
    );
  }
  await measure("close search", () => router.back());
  await measure("open the map", () => press("Map"), { quiet: 2000 });
  await measure("choose a kind on the map", () => pressWords("Bakery"), { quiet: 1500 });
  await measure("back to the list", () => press("List"));
  await measure("open the month", () => press("Month"));
  await measure("back to the list again", () => press("List"));
  await measure("open the profile", () => router.navigate("/profile"), { quiet: 1500 });
  await measure("back to the diary", () => router.navigate("/"));

  const all = require("../../src/db").db.getAllSync(
    "SELECT place_id AS id, count(*) AS count FROM visits GROUP BY place_id ORDER BY count(*) DESC",
  );
  const most = all[0];
  if (!most) return;
  await measure(`open the place with ${most.count} visits`, () =>
    router.push({ pathname: "/place/[id]", params: { id: most.id } }),
  );
  await measure("close the place", () => router.back());
  await measure("save a visit", () => places.saveVisit({ place: { id: most.id }, score: 8 }), {
    // Sending it to the account starts a second later, and is measured below.
    quiet: 600,
  });
  if (!readAccount()) return;
  await wait(4000);
  await tell({ name: "send that visit", scenario });
  await measure("send nothing new to the account", () => require("../../src/sync").sync());
  const lists = require("../../src/lists");
  await lists.refreshListContent("list-0");
  // So that what that asked for isn't counted below.
  await tell({ name: "open a list of 1,000", scenario });
  await measure("react in a list of 1,000", () =>
    lists.react({ listId: "list-0", personId: "priya", id: "visit-000600" }, "yum", true),
  );
}

/** Signed in on a fresh install: the whole diary arrives, and then its photos, for a while. */
async function restore() {
  const outbox = require("../../src/outbox");
  begin();
  while (!outbox.readStatus().hasReadAll) await wait(100);
  await tell({
    name: "restore every visit",
    scenario,
    settled: Date.now() - codeAt,
    ...counted(),
  });
  const before = outbox.readStatus().photosToFetch.size;
  begin();
  await wait(20_000);
  await tell({
    name: "restore photos for 20 seconds",
    scenario,
    photos: before - outbox.readStatus().photosToFetch.size,
    ...counted(),
  });
}

/** Whether the time limit on asking the server also cuts off a photo that is still arriving. */
async function slowPhoto() {
  const from = Date.now();
  const response = await require("../../src/account").send("GET", "/slow-photo");
  const answered = Date.now() - from;
  const { byteLength } = await response.arrayBuffer();
  await tell({
    name: `a slow photo of ${byteLength} bytes, answered after ${answered} ms`,
    scenario,
    settled: Date.now() - from,
  });
}

async function run() {
  if (scenario === "restore") {
    await restore();
    await slowPhoto();
  } else {
    const from = performance.now();
    while (drawing.commits === 0) await wait(20);
    while (!isQuiet(700) && performance.now() - from < 90_000) await wait(20);
    await tell({
      name: "open the app",
      scenario,
      settled: whole(Date.now() - (performance.now() - lastWork) - launchedAt),
      beforeCode: codeAt - launchedAt,
      ...counted(),
    });
    if (scenario === "tour") await tour();
  }
  await tell({ name: "done", scenario });
}

// Before the app reads it. Nobody real, and the key opens nothing. A phone keeps this even when the app
// is deleted, so it is emptied for someone who isn't signed in.
const profile = { id: "made-up", name: "Sam", photo: null, signIns: ["apple"], rules: null };
require("expo-secure-store").setItem(
  "account",
  Settings.get("signedIn") === "yes" ? JSON.stringify({ key: "made-up", profile }) : "",
);
require("../../src/settings").saveSetting("sign-in-offered", "yes");
// oxlint-disable-next-line import/no-unassigned-import -- This starts the app.
require("expo-router/entry");
run().catch((error) => tell({ name: "failed", scenario, error: String(error) }));
