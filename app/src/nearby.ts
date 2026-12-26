import { getForegroundPermissionsAsync } from "expo-location";
import { useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { AppState } from "react-native";
import { useWants, type Want } from "./places";
import { whereYouAre } from "./search-area";
import type { Position } from "./squares";
import { metresBetween } from "./uk-places";

// Places to try near where someone is as they open the diary. It is all worked out on the phone. It
// never asks for location, and where they are is neither saved nor sent.

/** About 15 minutes on foot, because streets are longer than a straight line. */
const shortWalk = 1000;
/** Nobody walks far enough in less for it to matter. */
const lookAgainAfter = 5 * 60 * 1000;

export type Nearby = { want: Want; metres: number };

/** Places to try a short walk away, the nearest first. None unless location is already allowed. */
export function useNearbyWants(): Nearby[] {
  const wants = useWants();
  const [here, setHere] = useState<{ position?: Position; at: number }>();
  const hasPins = wants.some(({ position }) => position);
  const lookedAt = here?.at;

  useFocusEffect(
    useCallback(() => {
      if (!hasPins) return;
      let open = true;
      const look = async () => {
        try {
          const { granted } = await getForegroundPermissionsAsync();
          if (!granted) return open && setHere(undefined);
          if (lookedAt && Math.abs(Date.now() - lookedAt) < lookAgainAfter) return;
          const { rough, ...position } = await whereYouAre();
          // With only a rough idea of where they are, it could be wrong about what is near.
          if (open) setHere({ position: rough ? undefined : position, at: Date.now() });
        } catch {
          // Nobody asked for this, so there is nothing to say. An older answer may be wrong by now.
          if (open) setHere(undefined);
        }
      };
      void look();
      const back = AppState.addEventListener("change", (state) => {
        if (state === "active") void look();
      });
      return () => {
        open = false;
        back.remove();
      };
    }, [hasPins, lookedAt]),
  );

  return useMemo(() => {
    const position = here?.position;
    if (!position) return [];
    return wants
      .flatMap((want) =>
        want.position ? [{ want, metres: metresBetween(position, want.position) }] : [],
      )
      .filter(({ metres }) => metres <= shortWalk)
      .sort((a, b) => a.metres - b.metres);
  }, [here, wants]);
}
