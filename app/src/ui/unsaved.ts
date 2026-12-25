import { usePreventRemove, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Alert, AppState } from "react-native";
import { type Draft, forgetDraft, readDraft, saveDraft, startOf } from "../draft";
import { forgetLastError, takeLastError } from "../last-error";
import { clearLeftoverPhotos } from "../photos";
import { useTheme } from "../theme";
import { useConfirm } from "./confirm";

/**
 * While there is something to lose, asks before the screen goes, however someone closes it. The
 * screen can't be pulled down meanwhile. Gives what to call just before leaving on purpose.
 */
export function useAskBeforeClosing(
  hasWork: boolean,
  { title, text, onThrow }: { title: string; text: string; onThrow?: () => void },
) {
  const confirm = useConfirm();
  const [isLeaving, setIsLeaving] = useState(false);
  const letGo = usePreventRemove(hasWork && !isLeaving, ({ repeat }) =>
    confirm(
      title,
      text,
      "Throw away",
      () => {
        onThrow?.();
        setIsLeaving(true);
        repeat();
      },
      "Keep editing",
    ),
  );
  return () => {
    setIsLeaving(true);
    letGo();
  };
}

const quietly = (work: () => void) => {
  try {
    work();
  } catch (error) {
    console.error(error);
  }
};

/** Keeps what someone is writing, so that it is still there if iOS ends the app. */
export function useKeptDraft(draft: Draft | undefined) {
  const isOver = useRef(false);
  const text = draft && JSON.stringify(draft);
  useEffect(() => {
    const keep = () => {
      if (isOver.current) return;
      quietly(() => (text ? saveDraft(JSON.parse(text) as Draft) : forgetDraft()));
    };
    // Not at every letter.
    const timer = setTimeout(keep, 500);
    // This is the last the app hears before iOS may end it.
    const away = AppState.addEventListener("change", (state) => {
      if (state !== "active") keep();
    });
    return () => {
      clearTimeout(timer);
      away.remove();
    };
  }, [text]);
  /** Call it once the visit is saved or thrown away. */
  return () => {
    isOver.current = true;
    quietly(forgetDraft);
  };
}

/**
 * Offers the visit that was being written when the app ended. Without one, offers to send us what
 * went wrong last time. Only one question at a start, and the visit matters more.
 */
export function useStartQuestion() {
  const router = useRouter();
  const { isDark } = useTheme();
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    const draft = readDraft();
    const look = { userInterfaceStyle: isDark ? ("dark" as const) : ("light" as const) };
    if (!draft) {
      if (!takeLastError()) return;
      Alert.alert(
        "Something went wrong last time",
        "Would you like to tell us, so that we can fix it? You’ll see what we get before you send it.",
        [
          { text: "No, thanks", style: "cancel", onPress: forgetLastError },
          {
            text: "Yes",
            onPress: () => router.push({ pathname: "/contact", params: { details: "yes" } }),
          },
        ],
        look,
      );
      return;
    }
    const { placeName, start } = draft;
    Alert.alert(
      "Carry on with your visit?",
      `You were writing about ${placeName ?? "a visit"} when TasteDiary closed.`,
      [
        {
          text: "Throw away",
          style: "destructive",
          onPress: () => {
            quietly(forgetDraft);
            clearLeftoverPhotos();
          },
        },
        {
          text: "Carry on",
          isPreferred: true,
          onPress: () => router.push({ pathname: "/log", params: startOf(start) }),
        },
      ],
      look,
    );
  }, [isDark, router]);
}
