import { type Rating, ratingOf, ratingWords } from "./dish-ratings";
import type { Download } from "./download";
import type { Audience } from "./lists";
import { countOf, listed, toDate, toPounds } from "./places";

const audiences: Record<Audience, string> = {
  me: "Only me",
  people: "People I choose",
  public: "Public",
};

/** People can type anything, and it must stay words. */
const safe = (text: string) =>
  text.replace(
    /[&<>"']/g,
    (letter) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[letter]!,
  );

const dayOf = (day: string) =>
  toDate(day).toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

const line = (label: string, text?: string) =>
  text ? `<p><span>${label}</span> ${safe(text)}</p>` : "";
const note = (text?: string) => (text ? `<p class="note">${safe(text)}</p>` : "");
const image = (path: string) => {
  const address = path.split("/").map(encodeURIComponent).join("/");
  return `<a href="${safe(address)}"><img loading="lazy" src="${safe(address)}" alt="${safe(path)}"></a>`;
};

const withWords = (dish: string, rating?: Rating) =>
  rating ? `${dish} (${ratingWords[rating]})` : dish;

/** The diary as a page that opens in any browser, with its photos in the folder beside it. */
export function diaryPage({ madeOn, places, visits, wants, lists }: Download) {
  const placeOf = new Map(places.map((place) => [place.id, place]));
  const listNames = (ids: string[] = []) =>
    listed(lists.filter(({ id }) => ids.includes(id)).map(({ name }) => name));
  const about = (placeId: string) => {
    const place = placeOf.get(placeId);
    return `<h3>${safe(place?.name ?? "")}</h3>
<p class="quiet">${safe([place?.kind, place?.address].filter(Boolean).join(" · "))}</p>`;
  };
  const inPage = visits.reduce((sum, { photos }) => sum + photos.length, 0);
  const missing = visits.reduce((sum, { photosMissing }) => sum + photosMissing, 0);
  const newestFirst = [...visits].reverse().sort((a, b) => b.visitedOn.localeCompare(a.visitedOn));

  return `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>My diary, from TasteDiary</title>
<style>
:root { color-scheme: light dark; }
body { font: 17px/1.5 system-ui, sans-serif; max-width: 42rem; margin: 0 auto; padding: 1.5rem; }
article { border-top: 1px solid #8886; padding: 1rem 0; }
h2 { margin-top: 2.5rem; }
h3, p { margin: 0.2rem 0; }
.quiet, span { opacity: 0.7; }
a { overflow-wrap: anywhere; }
.note { white-space: pre-wrap; margin: 0.6rem 0; }
.photos { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-top: 0.6rem; }
img { height: 11rem; max-width: 100%; border-radius: 0.6rem; }
</style>
</head>
<body>
<h1>My diary</h1>
<p>${countOf(visits.length, "visit")}, ${countOf(wants.length, "place")} to try and ${countOf(inPage, "photo")}, from TasteDiary on ${dayOf(madeOn)}.</p>
<p class="quiet">This is a copy to keep. TasteDiary can’t read it back in. It has your private notes and the names of who you were with, so take care who you give it to.</p>
${inPage > 0 ? `<p class="quiet">If you can’t see the photos here, they are in the folder called “photos”, beside this page.</p>` : ""}
${missing > 0 ? `<p><strong>${countOf(missing, "photo")} ${missing === 1 ? "wasn’t" : "weren’t"} on the phone when this was made, so ${missing === 1 ? "it isn’t" : "they aren’t"} here.</strong></p>` : ""}
<h2>Visits</h2>
${visits.length === 0 ? "<p>None yet.</p>" : ""}
${newestFirst
  .map(
    (visit) => `<article>
${about(visit.placeId)}
<p>${dayOf(visit.visitedOn)}</p>
<p><strong>${visit.score} out of 10</strong></p>
${line("Had:", visit.dishes.map((dish) => withWords(dish, ratingOf(visit.dishRatings ?? [], dish))).join(", "))}
${line("With:", listed(visit.people))}
${line("Paid:", visit.pricePence === undefined ? "" : toPounds(visit.pricePence))}
${note(visit.note)}
${line("In my lists:", listNames(visit.lists))}
${visit.photos.length > 0 ? `<div class="photos">${visit.photos.map(image).join("")}</div>` : ""}
${visit.photosMissing > 0 ? `<p class="quiet">${countOf(visit.photosMissing, "photo")} missing</p>` : ""}
</article>`,
  )
  .join("\n")}
<h2>Want to try</h2>
${wants.length === 0 ? "<p>None yet.</p>" : ""}
${[...wants]
  .reverse()
  .map(
    (want) => `<article>
${about(want.placeId)}
${note(want.note)}
${want.link ? `<p><span>Where I saw this:</span> <a href="${safe(want.link)}">${safe(want.link)}</a></p>` : ""}
${line("In my lists:", listNames(want.lists))}
</article>`,
  )
  .join("\n")}
${
  lists.length > 0
    ? `<h2>My lists</h2>
<ul>
${lists.map(({ name, audience }) => `<li>${safe(name)} <span>(${audiences[audience]})</span></li>`).join("\n")}
</ul>`
    : ""
}
</body>
</html>
`;
}
