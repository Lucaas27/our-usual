import { clearSharedPayloads, getSharedPayloads, type SharePayload } from "expo-sharing";
import { useRouter } from "expo-router";
import { useEffect } from "react";
import { AppState, Linking } from "react-native";
import { closePage } from "./link";
import { isWebLink } from "./web-link";

// What someone shares to TasteDiary from another app. The iPhone's share sheet leaves it on the phone
// and opens the app at `tastediary://expo-sharing`. Nothing here opens or fetches the shared page, so
// never call Expo's `useIncomingShare` or `getResolvedSharedPayloadsAsync`, which do.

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
  const name = (link && nameInMapLink(link)) ?? firstLine;
  return { text: name && name.length <= longestName ? name : undefined, link };
}

/** Maps apps often write the place's name in the link itself. */
function nameInMapLink(link: string) {
  const { hostname, pathname, searchParams } = new URL(link);
  const isApple = hostname === "maps.apple.com";
  if (!isApple && !/^(?:www\.|maps\.)?google\.[a-z.]+$/.test(hostname)) return undefined;
  const inPath = isApple ? undefined : /^\/maps\/place\/([^/@]+)/.exec(pathname)?.[1];
  const name = inPath
    ? readPath(inPath)
    : isApple || pathname.startsWith("/maps")
      ? (searchParams.get("name") ?? searchParams.get("q"))
      : undefined;
  // Some hold only a position.
  return name && /\p{L}/u.test(name) ? name.trim() : undefined;
}

function readPath(part: string) {
  try {
    return decodeURIComponent(part.replaceAll("+", " "));
  } catch {
    return undefined;
  }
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
          params: { ...(text && { text }), ...(link && { link }) },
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
