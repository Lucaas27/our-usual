import type { CameraRef } from "@maplibre/maplibre-react-native";
import { useRouter } from "expo-router";
import { Search } from "lucide-react-native";
import { useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { capital, dateName, type Kind, samePlace, usePlaces, useWants } from "../places";
import type { Area } from "../areas";
import { mapStart } from "../search-area";
import type { Position } from "../squares";
import { useTheme } from "../theme";
import { townsBeen } from "../towns-been";
import { type Bounds, savePlacesAround, type UkPlace, ukPlacesWithin } from "../uk-places";
import { RimCredit } from "./base-map";
import { Button } from "./button";
import { KindFilter } from "./kind-filter";
import { KindMark } from "./kind-mark";
import { MapSearch } from "./map-search";
import { MapSummary } from "./map-summary";
import { moveTime } from "./motion";
import { hasPosition, isWithin, type Pinned, PlacesMap, showAll } from "./places-map";
import { RimWithSeat, SideFact, StatusBarOverPicture } from "./rim";
import { ScoreCup } from "./score-cup";
import { WantMark } from "./want-mark";

/** Your places on a map, among all the others nearby. With `towns`, it opens on those there. */
export function DiaryMap({ towns = [] }: { towns?: string[] }) {
  const [bounds, setBounds] = useState<Bounds>();
  const [failed, setFailed] = useState(false);
  const [tapped, setTapped] = useState<Pinned | UkPlace>();
  /** From the first tap on, the map no longer moves to you by itself. */
  const [isInUse, setIsInUse] = useState(towns.length > 0);
  const [isSearching, setIsSearching] = useState(false);
  /** The postcode searched for, until the next search. */
  const [found, setFound] = useState<Area>();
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
  // Only the map's first view needs these.
  const [first] = useState(() =>
    towns.length === 0
      ? []
      : townsBeen(places)
          .towns.filter(({ id }) => towns.includes(id))
          .flatMap((town) => town.places.flatMap((place) => (hasPosition(place) ? [place] : []))),
  );
  const around = useOthers(bounds, kind);
  // One of yours stays out even if you gave it another kind.
  const others = around.places.filter((other) => !everyKind.some((mine) => samePlace(mine, other)));
  const inView = bounds ? pinned.filter((place) => isWithin(place, bounds)) : pinned;
  // The best place in view, until you tap another. One you've since logged is among your own.
  const isTapped = (place: Pinned) =>
    tapped !== undefined && ("id" in tapped ? tapped.id === place.id : samePlace(tapped, place));
  const other = tapped && !("id" in tapped) ? tapped : undefined;
  /** One found by searching may not be sure enough to be among the others. */
  const isShown =
    other &&
    (others.some(({ overtureId }) => overtureId === other.overtureId) ||
      (bounds !== undefined &&
        isWithin(other, bounds) &&
        (!kind || other.kind === kind) &&
        !everyKind.some((mine) => samePlace(mine, other))));
  const chosen = failed ? undefined : (inView.find(isTapped) ?? (isShown ? other : inView[0]));
  const last = chosen && "visits" in chosen ? chosen.visits[0] : undefined;
  const goTo = ({ longitude, latitude }: Position, zoom: number) => {
    setIsInUse(true);
    const isNear = bounds && isWithin({ position: { longitude, latitude } }, bounds);
    // Sliding across the country would only load maps that nobody looks at.
    const duration = isNear ? moveTime() : 0;
    camera.current?.easeTo({ center: [longitude, latitude], zoom, duration });
  };
  const middle = bounds
    ? { longitude: (bounds[0] + bounds[2]) / 2, latitude: (bounds[1] + bounds[3]) / 2 }
    : mapStart();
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
            inView={inView}
            others={others}
            chosen={chosen}
            onChoose={(place) => {
              setTapped(place);
              setIsInUse(true);
            }}
            startAtYou={!isInUse}
            first={first}
            padding={padding}
            found={found}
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
      >
        <RimCredit height={height} onPress={() => router.push("/credits")} />
      </RimWithSeat>
      <View style={{ position: "absolute", top: insets.top + 4, right: 16 }}>
        <Button
          label="Town or postcode"
          icon={Search}
          tone="card"
          height={44}
          maxFontSizeMultiplier={1.1}
          style={{ paddingHorizontal: 15 }}
          onPress={() => setIsSearching(true)}
        />
      </View>
      {isSearching ? (
        <MapSearch
          near={middle}
          onArea={(area) => {
            setIsSearching(false);
            setTapped(undefined);
            setFound(area.isExact ? area : undefined);
            goTo(area.position, area.zoom);
          }}
          onPlace={(place) => {
            setIsSearching(false);
            setFound(undefined);
            if (!place.position) {
              if ("id" in place) router.push({ pathname: "/place/[id]", params: { id: place.id } });
              return;
            }
            if (kind && place.kind !== kind) setKind(undefined);
            setTapped(place as Pinned | UkPlace);
            goTo(place.position, 15);
          }}
          onClose={() => setIsSearching(false)}
        />
      ) : null}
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
