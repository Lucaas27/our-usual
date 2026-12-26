// A made-up account server for measuring a big diary, on this Mac only:
//   server.mjs PORT RESULTS-FILE SIMULATOR-ID
//
// It answers as the real one does, at once and without checking who asks. The app being measured
// also sends its results here, one line of JSON for each.
import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { makeDiary } from "./diary.mjs";
import { makePictures } from "./pictures.mjs";

const [port, results, simulator] = process.argv.slice(2);
const changes = makeDiary();
const pictures = makePictures();
const picture = readFileSync(pictures.files[0]);
rmSync(pictures.folder, { recursive: true });
/** The same as the real server's: rows in a page, and photos in an account. */
const page = 200;
const mostPhotos = 5000;
/** An account that is full has those of the latest visits, because a phone sends them first. */
const firstPhoto = changes.flatMap(({ body }) => body.photos ?? []).length - mostPhotos;

const me = { id: "made-up", name: "Sam", photo: null, signIns: ["apple"], rules: null };
const person = { id: "made-up", name: "Sam", photo: null, joined: true };
const priya = { id: "priya", name: "Priya", photo: null, joined: true };
const lists = Array.from({ length: 20 }, (_, number) => ({
  id: `list-${number}`,
  name: `Made-up list ${number}`,
  audience: "people",
  ownerId: "made-up",
  news: 0,
  people: [person, priya],
}));
/** The most that two people can have in one list, which is where asking for all of it costs most. */
const entries = changes.slice(0, 1000).map(({ id, kind, body }, number) => ({
  id,
  kind,
  personId: number < 500 ? "made-up" : "priya",
  addedAt: 1_700_000_000 + number,
  body,
  comments: [],
  reactions: [],
  interested: [],
}));

let count = 0;
/** What the app holds in memory now, in megabytes. */
function memory() {
  const name = `${simulator}/.*/TasteDiary.app/TasteDiary( |$)`;
  const app = execFileSync("pgrep", ["-f", name], { encoding: "utf8" }).trim().split("\n")[0];
  const kilobytes = execFileSync("ps", ["-o", "rss=", "-p", app], { encoding: "utf8" });
  return Math.round(Number(kilobytes) / 1024);
}
const answer = (path, method, body) => {
  if (path === "/measured") {
    appendFileSync(
      results,
      `${JSON.stringify({ ...JSON.parse(body), requests: count, memory: memory() })}\n`,
    );
    count = 0;
    return { status: 204 };
  }
  count += 1;
  if (path === "/me") return { json: me };
  if (path === "/lists") return { json: { lists, invitations: [] } };
  if (/^\/lists\/[^/]+\/entries/.test(path)) {
    const query = new URLSearchParams(path.split("?")[1]);
    const from =
      entries.findIndex(
        ({ id, personId }) => id === query.get("after") && personId === query.get("person"),
      ) + 1;
    const some = entries.slice(from, from + page);
    return { json: { entries: some, guests: [], more: some.length === page, asOf: 1_800_000_000 } };
  }
  if (path.startsWith("/diary/changes?since=")) {
    const since = Number(path.split("=")[1]);
    const some = changes.filter(({ seq }) => seq > since).slice(0, page);
    return {
      json: {
        changes: some.map((change) => ({ ...change, seq: undefined })),
        next: some.at(-1)?.seq ?? since,
        more: some.length === page,
      },
    };
  }
  const photo = /\/photos\/photo-(\d+)\.jpg$/.exec(path);
  if (photo && method === "GET" && Number(photo[1]) >= firstPhoto) return { file: picture };
  if (method === "PUT" || method === "DELETE" || path === "/diary/changes") return { status: 204 };
  return { status: 404, json: { error: "not_found" } };
};

/** A photo over a connection so weak that it takes half a minute. */
async function drip(response) {
  response.writeHead(200, { "Content-Type": "image/jpeg", "Content-Length": picture.length });
  const part = Math.ceil(picture.length / 30);
  for (let from = 0; from < picture.length; from += part) {
    response.write(picture.subarray(from, from + part));
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  response.end();
}

createServer((request, response) => {
  const parts = [];
  request.on("data", (part) => parts.push(part));
  request.on("end", () => {
    if (request.url === "/slow-photo") return drip(response);
    const {
      status = 200,
      json,
      file,
    } = answer(request.url, request.method, Buffer.concat(parts).toString());
    response.writeHead(status, { "Content-Type": file ? "image/jpeg" : "application/json" });
    response.end(file ?? (json && JSON.stringify(json)));
  });
}).listen(Number(port), "127.0.0.1", () => console.log("ready"));
