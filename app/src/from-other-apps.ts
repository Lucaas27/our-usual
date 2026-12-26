import { clearSharedPayloads, getSharedPayloads, type SharePayload } from "expo-sharing";
import { useRouter } from "expo-router";
import { useEffect } from "react";
import { AppState, Linking } from "react-native";
import { closePage } from "./link";
import { readMapsLink } from "./maps-link";
import { isWebLink } from "./web-link";

// What someone shares to TasteDiary from another app. The iPhone's share sheet leaves it on the phone
// and opens the app at `tastediary://expo-sharing`. Nothing here opens or fetches the shared page, so
// never call Expo's `useIncomingShare` or `getResolvedSharedPayloadsAsync`, which do. The one link the
// app follows is a short one from Google Maps: see maps-link.ts.

/** Something to look for, and the page it came from. Either can be missing. */
type Shared = { text?: string; link?: string };

/** A whole caption finds nothing, so only something as short as a name is searched for. */
const longestName = 60;

export function readShared(payloads: Pick<SharePayload, "shareType" | "value">[]): Shared {
  const valuesOf = (type: string) =>
    payloads.filter(({ shareType }) => shareType === type).map(({ value }) => value);
  const text = valuesOf("text").join("\n");
  const inText = (text.match(/https?:\/\/\S+/gi) ?? []).map((found) =>
    found.replace(/[.,;:!?)\]}>"'’”]+$/, ""),
  );
  const link = [...valuesOf("url"), ...inText].find(isWebLink);
  const firstLine = text
    .replace(/https?:\/\/\S+/gi, "")
    .split("\n")
    .map((line) => line.replace(/[\s:([{“‘"'–—-]+$/, "").trim())
    .find(Boolean);
  const title = link && firstLine ? nameInTitle(firstLine, link) : firstLine;
  const name = (link && readMapsLink(link)?.name) ?? title;
  return { text: name && name.length <= longestName ? name : undefined, link };
}

/** Big websites, whose own name at the end of a title is never the place's. */
const bigSites =
  /(?:^|\.)(?:tripadvisor|google|instagram|facebook|tiktok|youtube|yelp|opentable|timeout|theguardian|bbc|wikipedia|reddit|x|twitter|threads|pinterest|deliveroo|just-eat|ubereats|thefork|resy|designmynight|squaremeal)\.[a-z.]+$/;

/**
 * The part of a page's title most likely to be a place. "Indian Restaurant In Covent Garden | Dishoom"
 * on dishoom.com is Dishoom, and "Dishoom - Google Search" is too.
 */
function nameInTitle(title: string, link: string) {
  const parts = title
    .split(/\s+[|•·–—-]\s+/)
    .map((part) => part.trim())
    .filter(Boolean);
  const { hostname } = new URL(link);
  const squashed = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const own = bigSites.test(hostname)
    ? undefined
    : parts.find((part) => {
        const name = squashed(part);
        return name.length > 2 && squashed(hostname).includes(name);
      });
  return own ?? parts[0];
}

/** What was shared, once. It leaves the shared part of the phone as soon as it is read. */
function takeShared() {
  try {
    const payloads = getSharedPayloads();
    if (payloads.length === 0) return undefined;
    clearSharedPayloads();
    return readShared(payloads);
  } catch (error) {
    console.error(error);
    return undefined;
  }
}

/** The address that the share sheet opens the app with. It is no screen. */
export const isShareAddress = (address: string) =>
  /^(?:[\w.+-]+:\/\/)?\/?expo-sharing\b/.test(address);

let isOpening = false;
/** Something was shared, and its screen is about to open. */
export const isOpeningShared = () => isOpening;

/** Opens "Add a place to try" with whatever another app shared, however the app was opened. */
export function useSharedFromOtherApps() {
  const router = useRouter();
  useEffect(() => {
    const look = () => {
      const shared = takeShared();
      if (!shared) return;
      const { text, link } = shared;
      isOpening = true;
      // It may have been shared from a web page that is open over the app.
      void closePage().then(() => {
        isOpening = false;
        router.push({
          pathname: "/want",
          // The router decodes these once more than it encodes them, which would change or lose a link
          // with a space or a percent sign in it.
          params: {
            ...(text && { text: encodeURIComponent(text) }),
            ...(link && { link: encodeURIComponent(link) }),
          },
        });
      });
    };
    look();
    const back = AppState.addEventListener("change", (state) => {
      if (state === "active") look();
    });
    const opened = Linking.addEventListener("url", ({ url }) => {
      if (isShareAddress(url)) look();
    });
    return () => {
      back.remove();
      opened.remove();
    };
  }, [router]);
}
