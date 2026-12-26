// Fills the diary of the app on a simulated iPhone: fill.mjs DOCUMENTS-FOLDER [signed-in | signed-out]
//
// The app must have been opened once, so that its own steps made the database. The photos are four
// made-up pictures, copied under 15,000 names, which takes next to no space on a Mac.
import { constants, copyFileSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { makeDiary } from "./diary.mjs";
import { makePictures } from "./pictures.mjs";

const [documents, who = "signed-in"] = process.argv.slice(2);
if (!documents) throw new Error("Say where the app keeps its documents");
const changes = makeDiary();
const db = new DatabaseSync(join(documents, "SQLite/tastediary.db"));
const [{ count }] = db.prepare("SELECT count(*) AS count FROM visits").all();
if (count > 0) throw new Error("There is a diary here already");

const put = (table, row) => {
  const columns = Object.keys(row);
  db.prepare(
    `INSERT OR IGNORE INTO ${table} (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`,
  ).run(...Object.values(row));
};
db.exec("PRAGMA foreign_keys = ON; BEGIN");
for (const { id, kind, changedAt, body } of changes) {
  const { place } = body;
  put("places", {
    id: place.id,
    name: place.name,
    kind: place.kind,
    overture_id: place.overtureId ?? null,
    address: place.address ?? null,
    longitude: place.position.longitude,
    latitude: place.position.latitude,
    created_at: place.createdAt,
  });
  const both = { note: body.note ?? null, created_at: body.createdAt, changed_at: changedAt };
  if (kind === "want") put("wants", { place_id: place.id, ...both });
  else {
    put("visits", {
      id,
      place_id: place.id,
      visited_on: body.visitedOn,
      score: body.score,
      price_pence: body.pricePence ?? null,
      ...both,
    });
    body.dishes.forEach((name, position) =>
      put("dishes", {
        visit_id: id,
        position,
        name,
        rating: body.dishRatings.find(({ dish }) => dish === name)?.rating ?? null,
      }),
    );
    body.people.forEach((name, position) => put("companions", { visit_id: id, position, name }));
    body.photos.forEach((file, position) => put("photos", { visit_id: id, position, file }));
  }
  if (who === "signed-out") put("unsent", { id, kind, changed_at: changedAt });
}
if (who === "signed-out") {
  db.exec("INSERT INTO photo_jobs (file, job) SELECT file, 'send' FROM photos");
} else {
  put("account_here", { id: 1, person_id: "made-up", seen: changes.length });
}
db.exec("COMMIT; PRAGMA wal_checkpoint(TRUNCATE)");
db.close();

const pictures = makePictures();
mkdirSync(join(documents, "photos"), { recursive: true });
changes
  .flatMap(({ body }) => body.photos ?? [])
  .forEach((name, index) =>
    copyFileSync(
      pictures.files[index % pictures.files.length],
      join(documents, "photos", name),
      constants.COPYFILE_FICLONE,
    ),
  );
rmSync(pictures.folder, { recursive: true });
console.log(`Filled ${who}: ${changes.length} visits and places to try`);
