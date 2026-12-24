import type { CameraRef } from "@maplibre/maplibre-react-native";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { capital, dateName, type Kind, samePlace, usePlaces, useWants } from "../places";
import { useTheme } from "../theme";
import { type Bounds, savePlacesAround, type UkPlace, ukPlacesWithin } from "../uk-places";
import { RimCredit } from "./base-map";
import { KindFilter } from "./kind-filter";
import { KindMark } from "./kind-mark";
import { MapSummary } from "./map-summary";
import { hasPosition, isWithin, type Pinned, PlacesMap, showAll } from "./places-map";
import { RimWithSeat, SideFact, StatusBarOverPicture } from "./rim";
import { ScoreCup } from "./score-cup";
import { WantMark } from "./want-mark";

/** Your places on a map, among all the others nearby. */
export function DiaryMap() {
  const [bounds, setBounds] = useState<Bounds>();
  const [failed, setFailed] = useState(false);
  const [tapped, setTapped] = useState<Pinned | UkPlace>();
  /** From the first tap on, the map no longer moves to you by itself. */
  const [isInUse, setIsInUse] = useState(false);
  const [kind, setKind] = useState<Kind>();
  const camera = useRef<CameraRef>(null);
  const { colours } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const places = usePlaces();
  const wants = useWants();
  const everyKind = [...places, ...wants];
  const all = kind ? everyKind.filter((place) => place.kind === kind) : everyKind;
  const pinned = all.filter(hasPosition);
  const around = useOthers(bounds, kind);
  // One of yours stays out even if you gave it another kind.
  const others = around.places.filter((other) => !everyKind.some((mine) => samePlace(mine, other)));
  const inView = bounds ? pinned.filter((place) => isWithin(place, bounds)) : pinned;
  // The best place in view, until you tap another. One you've since logged is among your own.
  const isTapped = (place: Pinned) =>
    tapped !== undefined && ("id" in tapped ? tapped.id === place.id : samePlace(tapped, place));
  const other = others.find(
    ({ overtureId }) => tapped && !("id" in tapped) && tapped.overtureId === overtureId,
  );
  const chosen = failed ? undefined : (inView.find(isTapped) ?? other ?? inView[0]);
  const last = chosen && "visits" in chosen ? chosen.visits[0] : undefined;
  const height = Math.max(260, window.height - insets.bottom - 370);
  const top = insets.top + 116;
  // A small phone has little map left between the buttons and the rim.
  const bottom = Math.min(150, Math.max(70, height - top - 80));
  const padding = { top, right: 72, bottom, left: 72 };
  return (
    <View style={{ flex: 1 }}>
      {/* The map is as light or dark as the theme, unlike a photo. */}
      <StatusBarOverPicture isPast />
      <RimWithSeat
        height={height}
        picture={
          <PlacesMap
            places={pinned}
            others={others}
            chosen={chosen}
            onChoose={(place) => {
              setTapped(place);
              setIsInUse(true);
            }}
            startAtYou={!isInUse}
            padding={padding}
            onSettle={setBounds}
            onFailed={setFailed}
            camera={camera}
          />
        }
        colour={chosen && "id" in chosen && !last ? colours.highlight : colours.accent}
        seat={
          !chosen ? undefined : "score" in chosen ? (
            <ScoreCup score={chosen.score} size={92} />
          ) : "id" in chosen ? (
            <WantMark size={84} />
          ) : (
            <KindMark kind={chosen.kind} size={84} />
          )
        }
        left={
          last ? (
            <SideFact label="Last visit" value={capital(dateName(last.visitedOn, "short"))} />
          ) : null
        }
        right={
          // Only what the last visit said, because an older answer may be out of date.
          last?.wouldGoBack === undefined ? null : (
            <SideFact end label="Would go back" value={last.wouldGoBack ? "Yes" : "No"} />
          )
        }
      >
        <RimCredit height={height} onPress={() => router.push("/credits")} />
      </RimWithSeat>
      <KindFilter kind={kind} onKind={setKind} top={insets.top + 56} />
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 6,
          paddingBottom: 24,
        }}
      >
        <MapSummary
          hasPins={pinned.length > 0}
          hasOthers={others.length > 0}
          kind={kind}
          onEveryKind={() => setKind(undefined)}
          around={around.state}
          chosen={chosen}
          withoutPosition={all.length - pinned.length}
          failed={failed}
          onShowAll={() => {
            setTapped(undefined);
            setIsInUse(true);
            showAll(camera.current, pinned, padding);
          }}
        />
      </ScrollView>
    </View>
  );
}

/** Zoomed out further than this, in degrees across, names would only be a jumble. */
const closeUp = 0.035;

/** Whether the places around are too small to tell apart, on their way, or couldn't be had. */
export type Around = "far" | "looking" | "missing" | "ready";

const none: UkPlace[] = [];

/** The real places in view, once the map is close enough to tell them apart. */
function useOthers(bounds: Bounds | undefined, kind: Kind | undefined) {
  const [saved, setSaved] = useState<{ for?: Bounds; state: Around; turn: number }>({
    state: "looking",
    turn: 0,
  });
  const near = bounds && bounds[2] - bounds[0] < closeUp ? bounds : undefined;
  useEffect(() => {
    if (!near) return;
    let open = true;
    const now = (state: Around) => {
      if (open) setSaved(({ turn }) => ({ for: near, state, turn: turn + 1 }));
    };
    const [west, south, east, north] = near;
    // Those already on the phone at once, and the rest when they arrive. Without signal they don't.
    void Promise.resolve().then(() => now("looking"));
    void savePlacesAround({
      longitude: (west + east) / 2,
      latitude: (south + north) / 2,
    }).then(
      ({ missing }) => now(missing > 0 ? "missing" : "ready"),
      (error: unknown) => {
        console.error(error);
        now("missing");
      },
    );
    return () => {
      open = false;
    };
  }, [near]);
  // Read again when more of them have arrived.
  const { turn } = saved;
  const places = useMemo(
    () => (near && turn > 0 ? ukPlacesWithin(near, kind) : none),
    [near, kind, turn],
  );
  const state: Around = !near ? "far" : saved.for === near ? saved.state : "looking";
  return { places, state };
}
