import type { CameraRef } from "@maplibre/maplibre-react-native";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ScrollView, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { capital, dateName, samePlace, usePlaces, useWants } from "../places";
import { useTheme } from "../theme";
import { type Bounds, savePlacesAround, type UkPlace, ukPlacesWithin } from "../uk-places";
import { RimCredit } from "./base-map";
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
  const camera = useRef<CameraRef>(null);
  const { colours } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const places = usePlaces();
  const wants = useWants();
  const all = [...places, ...wants];
  const pinned = all.filter(hasPosition);
  const others = useOthers(bounds).filter((other) => !all.some((mine) => samePlace(mine, other)));
  const inView = bounds ? pinned.filter((place) => isWithin(place, bounds)) : pinned;
  // The best place in view, until you tap another. One you've since logged is among your own.
  const isTapped = (place: Pinned) =>
    tapped !== undefined && ("id" in tapped ? tapped.id === place.id : samePlace(tapped, place));
  const other = others.find(
    ({ overtureId }) => tapped && !("id" in tapped) && tapped.overtureId === overtureId,
  );
  const chosen = failed ? undefined : (inView.find(isTapped) ?? other ?? inView[0]);
  const last = chosen && "visits" in chosen ? chosen.visits[0] : undefined;
  const height = Math.max(260, window.height - insets.bottom - 380);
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
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 6,
          paddingBottom: insets.bottom + 96,
        }}
      >
        <MapSummary
          hasPins={pinned.length > 0}
          hasOthers={others.length > 0}
          chosen={chosen}
          withoutPosition={all.length - pinned.length}
          failed={failed}
          onShowAll={() => {
            setTapped(undefined);
            setIsInUse(true);
            showAll(camera.current, pinned);
          }}
        />
      </ScrollView>
    </View>
  );
}

/** Zoomed out further than this, in degrees across, names would only be a jumble. */
const closeUp = 0.035;

/** The real places in view, once the map is close enough to tell them apart. */
function useOthers(bounds: Bounds | undefined) {
  const [places, setPlaces] = useState<UkPlace[]>([]);
  const near = bounds && bounds[2] - bounds[0] < closeUp ? bounds : undefined;
  useEffect(() => {
    if (!near) return;
    let open = true;
    const show = () => {
      if (open) setPlaces(ukPlacesWithin(near));
    };
    const [west, south, east, north] = near;
    // Those already on the phone at once, and the rest when they arrive. Without signal they don't.
    void Promise.resolve().then(show);
    void savePlacesAround({
      longitude: (west + east) / 2,
      latitude: (south + north) / 2,
    }).then(show, console.error);
    return () => {
      open = false;
    };
  }, [near]);
  return near ? places : [];
}
