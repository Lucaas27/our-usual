import Constants from "expo-constants";
import { useSyncExternalStore } from "react";
import { Linking } from "react-native";
import { openApp } from "./link";

// The server can stop supporting old versions of the app. Then only what needs it stops working: the
// diary is on the phone, and stays readable. See docs/old-versions.md.

export const version = () => Constants.expoConfig?.version;

/** Goes with every request, so that the server knows whether it can still answer. */
export function saysVersion(): Record<string, string> {
  const mine = version();
  return mine ? { "App-Version": mine } : {};
}

let isTooOld = false;
const listeners = new Set<() => void>();

/** Hears it from any answer. It lasts until the app is opened again, as an update makes it. */
export function noticeTooOld({ status }: Response) {
  if (status !== 426 || isTooOld) return;
  isTooOld = true;
  for (const listener of listeners) listener();
}

export const useIsTooOld = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => isTooOld,
  );

/** Opens TestFlight, or its page in the App Store. At launch, this becomes the app's own page. */
export const openUpdate = () =>
  Linking.openURL("itms-beta://").catch(() =>
    openApp("https://apps.apple.com/app/testflight/id899247664", "The App Store"),
  );
