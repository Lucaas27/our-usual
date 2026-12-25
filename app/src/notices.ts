import * as Notifications from "expo-notifications";
import { useRouter } from "expo-router";
import { useEffect } from "react";
import { AccountProblem, call, readAccount, useProfile, whenAccountChanges } from "./account";
import { entryKey } from "./list-places";
import { refreshLists } from "./lists";
import { isRecord } from "./records";
import { forgetSetting, readSetting, saveSetting } from "./settings";

// Notifications. This phone keeps which ones it wants, and tells the server where Apple can find it.
// The server decides who hears about what.

export type Wanted = { invitations: boolean; comments: boolean; reactions: boolean };
const wantsAny = (wanted: Wanted) => Object.values(wanted).includes(true);

export function readWanted(): Wanted {
  const saved = parse(readSetting("notices"));
  return {
    invitations: saved.invitations === true,
    comments: saved.comments === true,
    reactions: saved.reactions === true,
  };
}

/** Nothing for one that is damaged, so that all are off and can be chosen again. */
function parse(saved = "{}"): Record<string, unknown> {
  try {
    const wanted: unknown = JSON.parse(saved);
    return isRecord(wanted) ? wanted : {};
  } catch {
    return {};
  }
}

/** Asks the first time only. After a no, only the iPhone's settings can change it. */
async function mayNotify(ask: boolean) {
  const { granted, canAskAgain } = await Notifications.getPermissionsAsync();
  if (granted || !ask || !canAskAgain) return granted;
  const answer = await Notifications.requestPermissionsAsync({
    ios: { allowAlert: true, allowSound: true, allowBadge: false },
  });
  return answer.granted;
}

/** Whether the iPhone lets the app show notifications. */
export const isAllowed = () => mayNotify(false);

async function tellServer(wanted: Wanted) {
  const { data } = await Notifications.getDevicePushTokenAsync();
  await call("PUT", "/me/device", { token: String(data).toLowerCase(), ...wanted });
}

/** Says whether it worked. It doesn't if the iPhone keeps the app's notifications off. */
export async function saveWanted(wanted: Wanted) {
  if (wantsAny(wanted) && !(await mayNotify(true))) return false;
  const me = readAccount()?.key;
  await tellServer(wanted);
  // Whoever signed out meanwhile must not leave this for the next person.
  if (me && readAccount()?.key === me) saveSetting("notices", JSON.stringify(wanted));
  return true;
}

/** Apple can give a phone another address at any time, so the server hears it each time we open. */
async function refreshDevice() {
  const wanted = readWanted();
  if (!readAccount() || !wantsAny(wanted) || !(await isAllowed())) return;
  await tellServer(wanted);
}

let isSignedIn = readAccount() !== undefined;
whenAccountChanges(() => {
  const wasSignedIn = isSignedIn;
  isSignedIn = readAccount() !== undefined;
  if (isSignedIn || !wasSignedIn) return;
  // The server may not hear that they left, so Apple must stop too.
  forgetSetting("notices");
  Notifications.unregisterForNotificationsAsync().catch(quietly);
  Notifications.dismissAllNotificationsAsync().catch(quietly);
});

function quietly(error: unknown) {
  if (!(error instanceof AccountProblem)) console.error(error);
}

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

/** Opens what a notification is about when someone taps it. */
export function useNotices() {
  const router = useRouter();
  const me = useProfile()?.id;
  const tapped = Notifications.useLastNotificationResponse();

  useEffect(() => {
    refreshDevice().catch(quietly);
    const arrived = Notifications.addNotificationReceivedListener(() => {
      if (readAccount()) refreshLists().catch(quietly);
    });
    return () => arrived.remove();
  }, []);

  useEffect(() => {
    if (!tapped) return;
    // Otherwise the next start would open it again.
    Notifications.clearLastNotificationResponse();
    const about: unknown = tapped.notification.request.content.data;
    if (!me || !isRecord(about) || typeof about.list !== "string") return;
    if (about.kind === "invitations") {
      router.navigate("/lists");
    } else if (typeof about.person === "string" && typeof about.entry === "string") {
      const visit = entryKey({ personId: about.person, id: about.entry });
      const params = { id: about.list, key: visit, about: visit };
      router.push(
        about.isPublic === true
          ? { pathname: "/public/[id]/place/[key]", params }
          : { pathname: "/list/[id]/place/[key]", params },
      );
    }
  }, [tapped, me, router]);
}
