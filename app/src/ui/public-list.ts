import { useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { AccountProblem, useProfile } from "../account";
import { type Group, groupPlaces } from "../list-places";
import { type PublicList, readPublicList } from "../lists";
import { wordsFor } from "./work";

/** Someone else's public list, asked for again each time the screen comes into view. */
export function usePublicList(id: string) {
  const me = useProfile()?.id;
  const [list, setList] = useState<PublicList>();
  const [problem, setProblem] = useState<string>();
  const [isGone, setIsGone] = useState(false);
  const load = useCallback(async () => {
    try {
      setList(await readPublicList(id));
      setProblem(undefined);
    } catch (error) {
      if (error instanceof AccountProblem && error.reason === "no_list") {
        // What was here is private now, so it goes from the screen too.
        setList(undefined);
        setIsGone(true);
      } else setProblem(wordsFor(error));
    }
  }, [id]);
  useFocusEffect(
    useCallback(() => {
      if (me) void load();
    }, [me, load]),
  );

  const group = useMemo<Group>(
    () => ({
      listId: id,
      me,
      ownerId: list?.ownerId,
      people: list?.people ?? [],
      guests: list?.guests,
      asOf: list?.asOf,
      isPublic: true,
      reload: load,
    }),
    [id, me, list, load],
  );
  const places = useMemo(() => groupPlaces(list?.entries ?? []), [list]);
  return { me, list, group, places, problem, isGone, load };
}
