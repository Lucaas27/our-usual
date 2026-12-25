import { act, screen } from "@testing-library/react-native";
import { File, Paths } from "expo-file-system";
import { renderRouter } from "expo-router/testing-library";
import { db } from "../src/db";
import { fetchPhotos, noteReadAll } from "../src/outbox";
import { reloadPlaces, saveVisit } from "../src/places";
import { signOutAndClear } from "../src/sync";

const day = 24 * 60 * 60 * 1000;

/** A visit whose first photo isn't here, and that the account has been without for some days. */
function logWithoutPhoto(days: number) {
  const photos = ["one", "two"].map((text) => {
    const file = new File(Paths.cache, `${text}.jpg`);
    void file.write(text);
    return file.uri;
  });
  saveVisit({ place: { name: "Test Bakery", kind: "Bakery" }, score: 8, photos });
  const [first] = db.getAllSync<{ file: string }>("SELECT file FROM photos ORDER BY position");
  db.runSync("DELETE FROM photo_jobs");
  fetchPhotos([first!.file]);
  db.runSync("UPDATE photo_jobs SET missing_since = ?", [new Date().getTime() - days * day]);
  reloadPlaces();
}

afterEach(() => act(signOutAndClear));

async function openPlace() {
  const [place] = db.getAllSync<{ id: string }>("SELECT id FROM places");
  await renderRouter("./src/app", { initialUrl: `/place/${place!.id}` });
}

it("keeps a photo's space empty while it is on its way", async () => {
  await act(async () => logWithoutPhoto(1));
  await openPlace();
  expect(screen.getByLabelText("Photo 1 of 2, still on its way")).toBeOnTheScreen();
  expect(
    screen.queryByTestId("still drawing of Bakery", { includeHiddenElements: true }),
  ).toBeNull();
});

it("shows the drawing of the kind of place once a photo may never come", async () => {
  await act(async () => logWithoutPhoto(4));
  await openPlace();
  expect(screen.getByLabelText("Photo 1 of 2, missing")).toBeOnTheScreen();
  expect(
    screen.getAllByTestId("still drawing of Bakery", { includeHiddenElements: true }).length,
  ).toBeGreaterThan(0);
});

it("doesn't call such a photo arriving on the welcome screen", async () => {
  noteReadAll(true);
  await act(async () => logWithoutPhoto(1));
  await renderRouter("./src/app", { initialUrl: "/welcome" });
  expect(screen.getByText(/Your photos are still arriving, 1 of 2 so far/)).toBeOnTheScreen();
  await act(async () => {
    db.runSync("UPDATE photo_jobs SET missing_since = missing_since - ?", [3 * day]);
    reloadPlaces();
  });
  expect(
    screen.getByText(
      "Your diary is here: 1 visit and 1 photo. 1 photo never reached your account.",
    ),
  ).toBeOnTheScreen();
});
