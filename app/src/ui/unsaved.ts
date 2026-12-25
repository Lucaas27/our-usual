import { usePreventRemove } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { type Draft, forgetDraft, saveDraft } from "../draft";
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
