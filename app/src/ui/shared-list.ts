import { useFocusEffect } from "expo-router";
import { useCallback, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";
import { AccountProblem, useProfile } from "../account";
import { type Group, groupPlaces, type News, newsIn } from "../list-places";
import {
  readListContent,
  readLists,
  refreshListContent,
  refreshLists,
  useListContent,
  useLists,
} from "../lists";
import { useStatus } from "../outbox";

const nobody: never[] = [];

/** A list and its places, asked for again each time the screen comes into view. */
export function useSharedList(listId: string) {
  const me = useProfile()?.id;
  const list = useLists().lists.find(({ id }) => id === listId);
  const content = useListContent(listId);
  const [problem, setProblem] = useState<string>();
  const [isGone, setIsGone] = useState(false);
  const [news, setNews] = useState<News>();
  /** A new object each time an answer arrives while the screen is in view. */
  const [arrived, setArrived] = useState<{ asOf: number }>();
  const turn = useRef(0);

  const refresh = useCallback(async () => {
    turn.current += 1;
    const mine = turn.current;
    const isLate = () => mine !== turn.current;
    try {
      await refreshLists();
      const found = readLists().lists.find(({ id }) => id === listId);
      if (!found) {
        if (!isLate()) setIsGone(true);
        return;
      }
      await refreshListContent(listId);
      const fresh = readListContent(listId);
      if (isLate() || !fresh) return;
      setProblem(undefined);
      // Kept after it has been seen, for as long as the screen is open.
      const added = newsIn(fresh.entries, found.news, me);
      if (added) setNews(added);
      setArrived({ asOf: fresh.asOf });
    } catch (error) {
      if (isLate()) return;
      if (!(error instanceof AccountProblem)) console.error(error);
      setProblem(
        error instanceof AccountProblem
          ? error.message
          : "That didn’t work. Please try again in a little while.",
      );
    }
  }, [listId, me]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
      const back = AppState.addEventListener("change", (state) => {
        if (state === "active") void refresh();
      });
      return () => {
        back.remove();
        // An answer that comes after leaving hasn't been seen.
        turn.current += 1;
      };
    }, [refresh]),
  );

  // A visit just logged reaches the list only once it has been sent.
  const isSent = useStatus().unsent === 0;
  const wasSent = useRef(isSent);
  useFocusEffect(
    useCallback(() => {
      if (isSent && !wasSent.current) void refresh();
      wasSent.current = isSent;
    }, [isSent, refresh]),
  );

  const entries = content?.entries ?? nobody;
  const places = useMemo(() => groupPlaces(entries), [entries]);
  const group = useMemo<Group>(() => {
    const people = (list?.people ?? nobody).filter(({ joined }) => joined);
    return {
      listId,
      me,
      ownerId: list?.ownerId,
      people,
      guests: content?.guests,
      asOf: content?.asOf,
      isTogether: people.length > 1 && list?.audience !== "me",
    };
  }, [listId, me, list, content?.guests, content?.asOf]);
  return { list, content, places, group, problem, isGone, news, arrived, refresh };
}
