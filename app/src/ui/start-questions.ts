import { type Href, usePathname, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Alert, type AlertButton } from "react-native";
import { readAccount, refreshAccount, useProfile } from "../account";
import { forgetDraft, readDraft, startOf } from "../draft";
import { isOpeningShared, useSharedFromOtherApps } from "../from-other-apps";
import { forgetLastError, takeLastError } from "../last-error";
import { clearLeftoverPhotos } from "../photos";
import { asksForRules } from "../rules";
import { useTheme } from "../theme";
import { useIsTooOld } from "../version";
import { suspensions } from "./suspension";

// What opens by itself, mostly when the app starts. Something shared from another app goes first, and
// the rest wait until its screen has closed. They go one at a time, so that nothing piles up, in this
// order: a version that is too old, the rules, a suspension, what went wrong last time, and the visit
// that was being written.

/** Someone is in the middle of something here, so the next one waits until they are done. */
const busyScreens = /^\/(?:update|rules|name|sign-in|welcome|contact|log|want)$/;

/** How long the last two wait for the server, which may have something that goes before them. */
const patience = 2000;

/** Asks how the account is doing, and says how far that got. "none" is no account, or no answer. */
function useFirstAnswer() {
  const [answer, setAnswer] = useState<"waiting" | "slow" | "heard" | "none">(() =>
    readAccount() ? "waiting" : "none",
  );
  useEffect(() => {
    const timer = setTimeout(
      () => setAnswer((now) => (now === "waiting" ? "slow" : now)),
      patience,
    );
    void refreshAccount().then((isFresh) => {
      clearTimeout(timer);
      setAnswer(isFresh ? "heard" : "none");
    });
    return () => clearTimeout(timer);
  }, []);
  return answer;
}

/** Draws nothing. It is a component so that only it follows every change of screen. */
export function StartQuestions() {
  const router = useRouter();
  const path = usePathname();
  const { isDark } = useTheme();
  const isTooOld = useIsTooOld();
  const answer = useFirstAnswer();
  // Before the effect below, because someone is waiting for it.
  useSharedFromOtherApps();
  const suspended = useProfile()?.suspended ?? undefined;
  /** What they were told already. After that, their profile says so. */
  const told = useRef(suspended);
  const [wasSignedIn] = useState(() => readAccount() !== undefined);
  const [isAsking, setIsAsking] = useState(false);
  /** A screen that was asked for, until it is there. */
  const opening = useRef<string>(undefined);
  /** Each of these happens once. */
  const isDone = useRef({ tooOld: false, rules: false, error: false, draft: false });

  useEffect(() => {
    const done = isDone.current;
    if (!suspended) told.current = undefined;
    if (opening.current === path) opening.current = undefined;
    if (isAsking || opening.current) return;

    const open = (to: Extract<Href, { pathname: string }>) => {
      opening.current = to.pathname;
      router.push(to);
    };
    const ask = (title: string, words: string, buttons: AlertButton[]) => {
      setIsAsking(true);
      const closing = buttons.map((button) => ({
        ...button,
        onPress: () => {
          setIsAsking(false);
          button.onPress?.();
        },
      }));
      Alert.alert(title, words, closing, { userInterfaceStyle: isDark ? "dark" : "light" });
    };

    // It goes over anything, because nothing else reaches the account until they update.
    if (isTooOld && !done.tooOld) {
      done.tooOld = true;
      return open({ pathname: "/update" });
    }
    if (busyScreens.test(path) || isOpeningShared() || answer === "waiting") return;

    if (answer === "heard" && !done.rules) {
      done.rules = true;
      if (asksForRules()) return open({ pathname: "/rules" });
    }

    if (suspended && suspended !== told.current && answer !== "slow") {
      told.current = suspended;
      const { title, words } = suspensions[suspended];
      return ask(title, words, [{ text: "OK" }]);
    }

    if (!done.error) {
      done.error = true;
      // Someone whose account was just deleted has been told so. This can wait for the next start.
      const isGone = wasSignedIn && !readAccount();
      if (!isGone && takeLastError()) {
        return ask(
          "Something went wrong last time",
          "Would you like to tell us, so that we can fix it? You’ll see what we get before you send it.",
          [
            { text: "Not now", style: "cancel", onPress: forgetLastError },
            {
              text: "Report problem",
              onPress: () => open({ pathname: "/contact", params: { details: "yes" } }),
            },
          ],
        );
      }
    }

    if (!done.draft) {
      done.draft = true;
      const draft = readDraft();
      if (!draft) return;
      const { placeName, start } = draft;
      ask(
        "Continue your visit?",
        `You were writing about ${placeName ?? "a visit"} when TasteDiary closed.`,
        [
          { text: "Discard", style: "destructive", onPress: throwAway },
          {
            text: "Continue",
            isPreferred: true,
            onPress: () => open({ pathname: "/log", params: startOf(start) }),
          },
        ],
      );
    }
  }, [answer, isAsking, isDark, isTooOld, path, router, suspended, wasSignedIn]);
  return null;
}

function throwAway() {
  try {
    forgetDraft();
  } catch (error) {
    console.error(error);
  }
  clearLeftoverPhotos();
}
