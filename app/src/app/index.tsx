import type { CameraRef, LngLatBounds } from "@maplibre/maplibre-react-native";
import { useRouter } from "expo-router";
import { Bookmark, List, Map as MapIcon, Plus } from "lucide-react-native";
import { useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { usePlaces, useWants } from "../places";
import { floatShadow, useTheme } from "../theme";
import { MapCredit } from "../ui/base-map";
import { Button } from "../ui/button";
import { PlaceCard, PlaceRow } from "../ui/place-row";
import { MapSummary } from "../ui/map-summary";
import { hasPosition, isWithin, PlacesMap, showAll } from "../ui/places-map";
import { Text } from "../ui/text";
import { WantRow } from "../ui/want-row";

export default function PlacesScreen() {
  const [view, setView] = useState<"list" | "map">("list");
  const { colours } = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: colours.background }}>
      {view === "list" ? <PlacesList /> : <PlacesOnMap />}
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
  const count = tab === "been" ? places.length : wants.length;
  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        contentContainerStyle={{
          paddingTop: insets.top + 8,
          paddingBottom: insets.bottom + (tab === "try" ? 164 : 96),
          paddingHorizontal: 20,
        }}
      >
        <Text weight={500} colour={colours.muted} style={{ marginBottom: 6 }}>
          {count === 1 ? "My list, 1 place" : `My list, ${count} places`}
        </Text>
        <Heading size={34} />
        <View accessibilityRole="tablist" style={styles.tabs}>
          <Tab label="Been" selected={tab === "been"} onPress={() => setTab("been")} />
          <Tab label="Want to try" selected={tab === "try"} onPress={() => setTab("try")} />
        </View>
        {tab === "try" ? (
          wants.length > 0 ? (
            <View style={{ gap: 14 }}>
              {wants.map((want) => (
                <WantRow key={want.id} want={want} />
              ))}
            </View>
          ) : (
            <Empty
              title="Where do you want to go next?"
              text="Heard about somewhere good? Add it here so you don’t forget."
            />
          )
        ) : first ? (
          <View style={{ gap: 14 }}>
            <PlaceCard place={first} />
            {rest.map((place) => (
              <PlaceRow key={place.id} place={place} />
            ))}
          </View>
        ) : (
          <Empty
            title="Where did you last eat or drink?"
            text="Log that visit and it starts your list, best places first."
          />
        )}
      </ScrollView>
      {tab === "try" ? (
        <Button
          label="Add a place"
          icon={Bookmark}
          tone="highlight"
          onPress={() => router.push("/want")}
          style={[styles.add, floatShadow, { bottom: barBottom(insets.bottom) + 68 }]}
        />
      ) : null}
    </View>
  );
}

function Empty({ title, text }: { title: string; text: string }) {
  const { colours } = useTheme();
  return (
    <View style={[styles.empty, { backgroundColor: colours.card }]}>
      <Text weight={600} size={20}>
        {title}
      </Text>
      <Text colour={colours.muted}>{text}</Text>
    </View>
  );
}

// "places" and "near me" become filter buttons when filtering is built. Until then they are only words.
function Heading({ size }: { size: number }) {
  const { colours } = useTheme();
  const underline = [styles.underline, { borderColor: colours.accent }];
  return (
    <View
      accessible
      accessibilityRole="header"
      accessibilityLabel="Our best places near me"
      style={styles.heading}
    >
      <Text weight={700} size={size}>
        Our best
      </Text>
      <View style={underline}>
        <Text weight={700} size={size} colour={colours.accent}>
          places
        </Text>
      </View>
      <View style={underline}>
        <Text weight={700} size={size} colour={colours.accent}>
          near me
        </Text>
      </View>
    </View>
  );
}

function Tab({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const { colours } = useTheme();
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.tab, { borderColor: selected ? colours.ink : "transparent" }]}
    >
      <Text weight={600} size={17} colour={selected ? colours.ink : colours.muted}>
        {label}
      </Text>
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
  const places = usePlaces();
  const wants = useWants();
  const all = [...places, ...wants];
  const pinned = all.filter(hasPosition);
  const inView = bounds ? pinned.filter((place) => isWithin(place, bounds)) : pinned;
  // The best place in view, until you tap another.
  const chosen = inView.find(({ id }) => id === tapped) ?? inView[0];
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1 }}>
        <PlacesMap
          places={pinned}
          chosen={chosen?.id}
          onChoose={setTapped}
          onSettle={setBounds}
          onFailed={setFailed}
          camera={camera}
        />
        <View
          style={[
            styles.pill,
            floatShadow,
            { top: insets.top + 6, backgroundColor: colours.float },
          ]}
        >
          <Heading size={21} />
        </View>
        <MapCredit bottom={36} onPress={() => router.push("/credits")} />
      </View>
      <View
        style={[
          styles.sheet,
          { backgroundColor: colours.background, paddingBottom: insets.bottom + 88 },
        ]}
      >
        <MapSummary
          pinned={pinned}
          inView={inView}
          chosen={chosen}
          withoutPosition={all.length - pinned.length}
          failed={failed}
          onShowAll={() => {
            setTapped(undefined);
            showAll(camera.current, pinned);
          }}
        />
      </View>
    </View>
  );
}

const barBottom = (inset: number) => Math.max(inset - 10, 16);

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
    <View pointerEvents="box-none" style={[styles.bottomBar, { bottom: barBottom(insets.bottom) }]}>
      <View style={[styles.switch, floatShadow, { backgroundColor: colours.float }]}>
        {(["list", "map"] as const).map((option) => (
          <Button
            key={option}
            label={option === "list" ? "List" : "Map"}
            icon={option === "list" ? List : MapIcon}
            tone={view === option ? "ink" : "float"}
            selected={view === option}
            height={48}
            onPress={() => onChange(option)}
            style={{ flex: 1, paddingHorizontal: 8 }}
          />
        ))}
      </View>
      <Button
        label="Log a visit"
        icon={Plus}
        onPress={() => router.push("/log")}
        style={floatShadow}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  heading: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 10 },
  underline: { borderBottomWidth: 3, borderStyle: "dashed" },
  tabs: { flexDirection: "row", gap: 24, marginTop: 10, marginBottom: 16 },
  tab: { minHeight: 44, justifyContent: "center", borderBottomWidth: 3 },
  empty: { padding: 20, gap: 6, borderRadius: 24 },
  pill: {
    position: "absolute",
    left: 16,
    right: 16,
    minHeight: 60,
    borderRadius: 32,
    alignItems: "center",
    justifyContent: "center",
  },
  sheet: {
    marginTop: -28,
    padding: 20,
    gap: 14,
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
  },
  add: { position: "absolute", right: 16 },
  bottomBar: {
    position: "absolute",
    left: 16,
    right: 16,
    flexDirection: "row",
    justifyContent: "space-between",
  },
  switch: { width: 194, padding: 4, borderRadius: 28, flexDirection: "row" },
});
