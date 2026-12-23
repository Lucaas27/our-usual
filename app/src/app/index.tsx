import type { CameraRef, LngLatBounds } from "@maplibre/maplibre-react-native";
import { Link, useRouter } from "expo-router";
import { List, Map as MapIcon, Plus, SlidersHorizontal } from "lucide-react-native";
import { useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  addressToTellApart,
  capital,
  countOf,
  dateName,
  photosOf,
  type Place,
  usePlaces,
  useWants,
} from "../places";
import { onPicture, useTheme } from "../theme";
import { MapCredit } from "../ui/base-map";
import { Button } from "../ui/button";
import { MapSummary } from "../ui/map-summary";
import { Photo } from "../ui/photo";
import { placeLine, PlaceRow } from "../ui/place-row";
import { hasPosition, isWithin, PlacesMap, showAll } from "../ui/places-map";
import {
  Fade,
  PictureButton,
  PictureTitle,
  RimWithSeat,
  Saucers,
  SideFact,
  StatusBarOverPicture,
  usePastPicture,
} from "../ui/rim";
import { ScoreCup } from "../ui/score-cup";
import { Text } from "../ui/text";
import { WantMark } from "../ui/want-mark";
import { WantRow } from "../ui/want-row";

export default function PlacesScreen() {
  const [view, setView] = useState<"list" | "map">("list");
  const { colours } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  return (
    <View style={{ flex: 1, backgroundColor: colours.background }}>
      {view === "list" ? <PlacesList /> : <PlacesOnMap />}
      <View style={{ position: "absolute", right: 16, top: insets.top + 4 }}>
        <PictureButton label="Your data" onPress={() => router.push("/data")}>
          <SlidersHorizontal size={22} color={onPicture.ink} />
        </PictureButton>
      </View>
      <BottomBar view={view} onChange={setView} />
    </View>
  );
}

function PlacesList() {
  const [tab, setTab] = useState<"been" | "try">("been");
  const { colours } = useTheme();
  const insets = useSafeAreaInsets();
  const places = usePlaces();
  const [first, ...rest] = places;
  const wants = useWants();
  const router = useRouter();
  const height = insets.top + 276;
  const { isPast, onScroll } = usePastPicture(height);
  const photo = tab === "been" && first ? photosOf(first)[0] : undefined;
  const isTry = tab === "try";
  // Big letters need the whole width, so the button goes below them.
  const isBigText = useWindowDimensions().fontScale > 1.2;
  return (
    <>
      <StatusBarOverPicture isPast={isPast} />
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        onScroll={onScroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + 120 }}
      >
        <RimWithSeat
          height={height}
          picture={photo ? <Photo name={photo} style={{ flex: 1 }} /> : <Saucers />}
          shaded={photo !== undefined}
          colour={isTry ? colours.highlight : colours.accent}
          seat={
            isTry ? (
              <WantMark size={84} />
            ) : first ? (
              <ScoreCup score={first.score} size={92} />
            ) : undefined
          }
          left={
            <Tab
              label="Been"
              count={places.length}
              selected={!isTry}
              onPress={() => setTab("been")}
            />
          }
          right={
            <Tab
              end
              label="Want to try"
              count={wants.length}
              selected={isTry}
              onPress={() => setTab("try")}
            />
          }
        >
          <Text
            weight={600}
            size={17}
            colour={onPicture.ink}
            style={{ position: "absolute", left: 20, top: insets.top + 14 }}
          >
            My list
          </Text>
          {isTry ? (
            <View pointerEvents="box-none" style={[styles.next, isBigText && styles.stacked]}>
              <PictureTitle
                title={wants.length > 0 ? "Where next?" : "Where do you want to go next?"}
                text={wants.length > 0 ? "Saved for later" : undefined}
              />
              <Button
                label="Add a place"
                icon={Plus}
                tone="highlight"
                height={46}
                onPress={() => router.push("/want")}
                style={{
                  borderRadius: 14,
                  paddingHorizontal: 14,
                  marginBottom: 14,
                  marginLeft: 20,
                }}
              />
            </View>
          ) : first ? (
            <BestPlace place={first} />
          ) : (
            <PictureTitle title="Where did you last eat or drink?" />
          )}
        </RimWithSeat>
        <View style={{ paddingHorizontal: 20, paddingTop: 22 }}>
          {isTry ? (
            wants.length > 0 ? (
              wants.map((want) => <WantRow key={want.id} want={want} />)
            ) : (
              <Text colour={colours.muted} style={styles.empty}>
                Heard about somewhere good? Add it here so you don’t forget.
              </Text>
            )
          ) : first ? (
            <View style={{ gap: 14 }}>
              {rest.map((place) => (
                <PlaceRow key={place.id} place={place} />
              ))}
            </View>
          ) : (
            <Text colour={colours.muted} style={styles.empty}>
              Log that visit and it starts your list, best places first.
            </Text>
          )}
        </View>
      </ScrollView>
    </>
  );
}

/** The top place gets the big picture, and all of it can be tapped. */
function BestPlace({ place }: { place: Place }) {
  return (
    <Link href={{ pathname: "/place/[id]", params: { id: place.id } }} asChild>
      <Pressable accessibilityRole="button" style={{ flex: 1 }}>
        <PictureTitle
          title={place.name}
          text={[placeLine(place), addressToTellApart(place)].filter(Boolean).join("\n")}
        />
      </Pressable>
    </Link>
  );
}

function Tab({
  label,
  count,
  selected,
  end = false,
  onPress,
}: {
  label: string;
  count: number;
  selected: boolean;
  end?: boolean;
  onPress: () => void;
}) {
  const { colours } = useTheme();
  const textAlign = end ? "right" : "left";
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityValue={{ text: countOf(count, "place") }}
      accessibilityState={{ selected }}
      hitSlop={10}
      onPress={onPress}
      style={{ gap: 1 }}
    >
      <Text
        weight={600}
        size={17}
        colour={selected ? colours.ink : colours.muted}
        maxFontSizeMultiplier={1.2}
        style={{ textAlign }}
      >
        {label}
      </Text>
      <Text size={14} colour={colours.muted} maxFontSizeMultiplier={1.3} style={{ textAlign }}>
        {countOf(count, "place")}
      </Text>
      <View
        style={[styles.underline, { backgroundColor: selected ? colours.accent : "transparent" }]}
      />
    </Pressable>
  );
}

function PlacesOnMap() {
  const [bounds, setBounds] = useState<LngLatBounds>();
  const [failed, setFailed] = useState(false);
  const [tapped, setTapped] = useState<string>();
  const camera = useRef<CameraRef>(null);
  const { colours } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const places = usePlaces();
  const wants = useWants();
  const all = [...places, ...wants];
  const pinned = all.filter(hasPosition);
  const inView = bounds ? pinned.filter((place) => isWithin(place, bounds)) : pinned;
  // The best place in view, until you tap another.
  const best = inView.find(({ id }) => id === tapped) ?? inView[0];
  const chosen = failed ? undefined : best;
  const last = chosen && "visits" in chosen ? chosen.visits[0] : undefined;
  return (
    <View style={{ flex: 1 }}>
      {/* The map is as light or dark as the theme, unlike a photo. */}
      <StatusBarOverPicture isPast />
      <RimWithSeat
        height={Math.max(260, window.height - insets.bottom - 380)}
        picture={
          <PlacesMap
            places={pinned}
            chosen={chosen?.id}
            onChoose={setTapped}
            onSettle={setBounds}
            onFailed={setFailed}
            camera={camera}
          />
        }
        colour={chosen && !last ? colours.highlight : colours.accent}
        seat={
          !chosen ? undefined : "score" in chosen ? (
            <ScoreCup score={chosen.score} size={92} />
          ) : (
            <WantMark size={84} />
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
        <MapCredit bottom={10} onPress={() => router.push("/credits")} />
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
          chosen={chosen}
          withoutPosition={all.length - pinned.length}
          failed={failed}
          onShowAll={() => {
            setTapped(undefined);
            showAll(camera.current, pinned);
          }}
        />
      </ScrollView>
    </View>
  );
}

function BottomBar({
  view,
  onChange,
}: {
  view: "list" | "map";
  onChange: (view: "list" | "map") => void;
}) {
  const { colours } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  return (
    <View
      pointerEvents="box-none"
      style={[styles.bottomBar, { paddingBottom: Math.max(insets.bottom - 6, 16) }]}
    >
      <Fade />
      <View style={[styles.switch, { backgroundColor: colours.card }]}>
        {(["list", "map"] as const).map((option) => (
          <Button
            key={option}
            label={option === "list" ? "List" : "Map"}
            icon={option === "list" ? List : MapIcon}
            tone={view === option ? "ink" : "card"}
            selected={view === option}
            height={48}
            maxFontSizeMultiplier={1.1}
            onPress={() => onChange(option)}
            style={{ flex: 1, paddingHorizontal: 8, borderRadius: 14 }}
          />
        ))}
      </View>
      <Button
        label="Log a visit"
        icon={Plus}
        maxFontSizeMultiplier={1.1}
        onPress={() => router.push("/log")}
        style={{ borderRadius: 18 }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  next: { flex: 1, flexDirection: "row", alignItems: "flex-end", paddingRight: 20 },
  stacked: { flexDirection: "column", alignItems: "flex-start" },
  empty: { textAlign: "center", paddingHorizontal: 20 },
  underline: { height: 3, borderRadius: 2, marginTop: 6 },
  bottomBar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: 56,
    paddingHorizontal: 16,
    flexDirection: "row",
    justifyContent: "space-between",
  },
  switch: { width: 194, padding: 4, borderRadius: 18, flexDirection: "row" },
});
