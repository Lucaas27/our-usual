import { findPostcode } from "./areas";
import type { PlaceInfo } from "./places";
import type { Position } from "./squares";
import { savePlacesAround, sharedNamed } from "./uk-places";

// What a link from a maps app says about a place. Google Maps shares only a short link that names
// nothing, so the phone asks Google where that one leads. It is the only shared link that the app
// ever follows, and it stops at Google's first answer: the page itself is never fetched.

/** Any can be missing. */
export type MapPlace = { name?: string; address?: string; position?: Position };

const askFor = 6_000;
const matchFor = 6_000;

const isGoogle = (hostname: string) => /^(?:www\.|maps\.)?google\.[a-z.]+$/.test(hostname);

/** One that says nothing until Google is asked. */
export function isShortMapsLink(link: string) {
  const { hostname, pathname } = new URL(link);
  return hostname === "maps.app.goo.gl" || (hostname === "goo.gl" && pathname.startsWith("/maps/"));
}

/** What the link itself says. Undefined for one that isn't from a maps app. */
export function readMapsLink(link: string): MapPlace | undefined {
  const { hostname, pathname, searchParams } = new URL(link);
  if (hostname === "maps.apple.com") {
    return {
      name: nameOf(searchParams.get("name") ?? searchParams.get("q")),
      position: positionOf(searchParams.get("coordinate") ?? searchParams.get("ll")),
    };
  }
  if (!isGoogle(hostname) || !(hostname.startsWith("maps.") || pathname.startsWith("/maps"))) {
    return undefined;
  }
  const inPath = /^\/maps\/place\/([^/@]+)/.exec(pathname)?.[1];
  // After the @ is only where the map was, which can be streets away from the place.
  const pin = inPath && /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/.exec(pathname);
  const told = nameOf(
    inPath ? readPath(inPath) : (searchParams.get("name") ?? searchParams.get("q")),
  );
  if (pin) return { name: told, position: positionOf(`${pin[1]},${pin[2]}`) };
  // What the Google Maps app shares has no pin: "Test Café, 8 Example St, Testham AB1 2CD".
  const [name, ...address] = told?.split(",") ?? [];
  return { name: nameOf(name), address: address.join(",").trim() || undefined };
}

/** Roughly where an address is. The postcodes come with the app, so nobody is asked. */
async function byPostcode(address: string) {
  const [postcode] = /\b[A-Z]{1,2}\d[A-Z\d]? \d[A-Z]{2}\b/.exec(address) ?? [];
  return postcode ? findPostcode(postcode).catch(() => undefined) : undefined;
}

/** Some hold only a position. */
const nameOf = (name: string | null | undefined) =>
  name && /\p{L}/u.test(name) ? name.trim() : undefined;

function readPath(part: string) {
  try {
    return decodeURIComponent(part.replaceAll("+", " "));
  } catch {
    return undefined;
  }
}

function positionOf(text: string | null): Position | undefined {
  const [, north, east] = /^(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)$/.exec(text ?? "") ?? [];
  const position = { latitude: Number(north), longitude: Number(east) };
  // The map squares have an end, short of the poles.
  return Math.abs(position.latitude) <= 85 && Math.abs(position.longitude) <= 180
    ? position
    : undefined;
}

/** Asks Google where its short link leads. It hears the link, and nothing about the diary. */
async function follow(link: string): Promise<MapPlace | undefined> {
  const { host, pathname, search } = new URL(link);
  const answer = await fetch(`https://${host}${pathname}${search}`, {
    redirect: "manual",
    credentials: "omit",
    signal: AbortSignal.timeout(askFor),
  });
  const leadsTo = answer.headers.get("location");
  return leadsTo ? readMapsLink(leadsTo) : undefined;
}

/** What a shared maps link comes to, and the real place it means if there is only one it can be. */
export async function placeFromMaps(
  link: string,
): Promise<MapPlace & { place?: PlaceInfo & { overtureId: string } }> {
  let told: MapPlace | undefined;
  try {
    told = isShortMapsLink(link) ? await follow(link) : readMapsLink(link);
  } catch {
    // Without signal, or with an answer that makes no sense, there is still the search.
    return {};
  }
  const { name, address } = told ?? {};
  const position = told?.position ?? (address ? await byPostcode(address) : undefined);
  if (!name || !position) return { name, position };
  await Promise.race([
    savePlacesAround(position),
    new Promise((done) => {
      setTimeout(done, matchFor);
    }),
  ]);
  return { name, position, place: sharedNamed(name, position, address) };
}
