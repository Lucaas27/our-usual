import { useSyncExternalStore } from "react";

/** What another page asked to see in the diary. */
export type DiaryAsk = {
  /** New each time, so that asking for the same twice works twice. */
  turn: number;
  /** A month of the calendar, like 2026-12. */
  month?: string;
  /** The IDs of towns on the map. */
  towns?: string[];
};

// Kept here and not in the page's address, because a page that is already open doesn't get a new one.
let ask: DiaryAsk = { turn: 0 };
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function askDiary(wanted: Pick<DiaryAsk, "month"> | Pick<DiaryAsk, "towns">) {
  ask = { ...wanted, turn: ask.turn + 1 };
  for (const listener of listeners) listener();
}

export const useDiaryAsk = () => useSyncExternalStore(subscribe, () => ask);
