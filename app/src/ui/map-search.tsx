import { ChevronRight, MapPin } from "lucide-react-native";
import { type ReactNode, useDeferredValue, useEffect, useMemo, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { type Area, findAreas, loadPostcodes, loadSmallAreas } from "../areas";
import { type Place, samePlace, usePlaces, useWants, type Want } from "../places";
import type { Position } from "../squares";
import { useTheme } from "../theme";
import { finder, savePlacesAround, searchable, searchUkPlaces, type UkPlace } from "../uk-places";
import { kindIcons } from "./kind-pill";
import { Marked } from "./marked";
import { StatusBarOverPicture } from "./rim";
import { ScoreCup } from "./score-cup";
import { SearchBar } from "./search-bar";
import { Text } from "./text";
import { WantMark } from "./want-mark";

/** Finds a town, a postcode or a place, for the map to go to. */
export function MapSearch({
  near,
  onArea,
  onPlace,
  onClose,
}: {
  /** The middle of the map. */
  near: Position;
  onArea: (area: Area) => void;
  onPlace: (place: Place | Want | UkPlace) => void;
  onClose: () => void;
}) {
  const { colours } = useTheme();
  const insets = useSafeAreaInsets();
  const [typed, setTyped] = useState("");
  // Typing goes ahead of the results, so no letter is lost.
  const text = useDeferredValue(typed.trim());
  // The map stays still behind this.
  const [middle] = useState(near);
  const { postcodes, hasAreas } = useAreas();
  const { arrived, missing } = usePlacesNear(middle);
  const places = usePlaces();
  const wants = useWants();

  const allAreas = useMemo(
    // Searched again once the smaller ones are ready.
    () => (hasAreas || text ? findAreas(text, middle, postcodes) : []),
    [text, middle, postcodes, hasAreas],
  );
  const mine = useMemo(() => {
    if (!text) return [];
    const match = finder(text);
    return [...places, ...wants]
      .map((place) => ({
        place,
        score: match(searchable(place.name, `${place.address ?? ""} ${place.kind}`)),
      }))
      .filter(({ score }) => score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 5)
      .map(({ place }) => place);
  }, [text, places, wants]);
  const others = useMemo(
    () =>
      // Searched again once more have arrived.
      text && arrived >= 0
        ? searchUkPlaces(text, middle)
            .filter((other) => ![...places, ...wants].some((one) => samePlace(one, other)))
            .slice(0, 5)
        : [],
    [text, middle, arrived, places, wants],
  );
  // Leaves room for the places above the keyboard.
  const areas = allAreas.slice(0, mine.length + others.length > 0 ? 3 : 5);
  const isNothing = areas.length + mine.length + others.length === 0;
  return (
    <Modal animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <StatusBarOverPicture isPast />
      <View style={{ flex: 1, backgroundColor: colours.background, paddingTop: insets.top + 4 }}>
        <SearchBar
          label="Find a town, postcode or place"
          placeholder="Town, postcode or place"
          value={typed}
          onChange={setTyped}
          onCancel={onClose}
        />
        <ScrollView
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          automaticallyAdjustKeyboardInsets
          contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: insets.bottom + 24 }}
        >
          <Group title="Go to" isShown={areas.length > 0}>
            {areas.map((area) => (
              <Row
                key={`${area.name} ${area.position.latitude} ${area.position.longitude}`}
                icon={<MapPin size={22} color={colours.accent} />}
                title={area.name}
                detail={area.detail}
                typed={text}
                onPress={() => onArea(area)}
              />
            ))}
          </Group>
          <Group title="Your places" isShown={mine.length > 0}>
            {mine.map((place) => (
              <PlaceRow
                key={place.id}
                place={place}
                typed={text}
                end={
                  "score" in place ? (
                    <ScoreCup score={place.score} size={48} />
                  ) : (
                    <WantMark size={44} />
                  )
                }
                onPress={() => onPlace(place)}
              />
            ))}
          </Group>
          <Group title="On this part of the map" isShown={others.length > 0}>
            {others.map((place) => (
              <PlaceRow
                key={place.overtureId}
                place={place}
                typed={text}
                onPress={() => onPlace(place)}
              />
            ))}
          </Group>
          {text === "" || isNothing ? (
            <Text accessibilityLiveRegion="polite" colour={colours.muted} style={styles.empty}>
              {text === ""
                ? "Go to a town or postcode, or find a place by name."
                : `Nothing called “${text}”. Try a bigger town nearby, or a postcode.`}
            </Text>
          ) : null}
          {text !== "" && missing ? (
            <Text size={15} colour={colours.muted} style={styles.note}>
              Other places here need a signal.
            </Text>
          ) : null}
          {text === "" || (!isNothing && mine.length + others.length === 0) ? (
            <Text size={15} colour={colours.muted} style={styles.note}>
              Towns and postcodes are found on your phone. What you type isn’t sent anywhere.
            </Text>
          ) : null}
        </ScrollView>
      </View>
    </Modal>
  );
}

/** Reads the areas and postcodes that come with the app. */
function useAreas() {
  const [postcodes, setPostcodes] = useState<Uint8Array>();
  const [hasAreas, setHasAreas] = useState(false);
  useEffect(() => {
    let open = true;
    loadPostcodes().then((bytes) => {
      if (open) setPostcodes(bytes);
    }, console.error);
    loadSmallAreas().then(() => {
      if (open) setHasAreas(true);
    }, console.error);
    return () => {
      open = false;
    };
  }, []);
  return { postcodes, hasAreas };
}

/** Fetches the places around, in case the map was too far out to need them. */
function usePlacesNear(position: Position) {
  const [state, setState] = useState({ arrived: 0, missing: false });
  useEffect(() => {
    let open = true;
    savePlacesAround(position).then(({ missing }) => {
      if (open) setState({ arrived: 1, missing: missing > 0 });
    }, console.error);
    return () => {
      open = false;
    };
  }, [position]);
  return state;
}

function Group({
  title,
  isShown,
  children,
}: {
  title: string;
  isShown: boolean;
  children: ReactNode;
}) {
  const { colours } = useTheme();
  if (!isShown) return null;
  return (
    <>
      <Text accessibilityRole="header" size={15} colour={colours.muted} style={styles.title}>
        {title}
      </Text>
      {children}
    </>
  );
}

function PlaceRow({
  place,
  ...row
}: {
  place: Place | Want | UkPlace;
  typed: string;
  end?: ReactNode;
  onPress: () => void;
}) {
  const { colours } = useTheme();
  const Icon = kindIcons[place.kind];
  return (
    <Row
      icon={<Icon size={22} color={colours.accent} />}
      title={place.name}
      detail={[place.kind, place.address].filter(Boolean).join(", ")}
      {...row}
    />
  );
}

function Row({
  icon,
  title,
  detail,
  typed,
  end,
  onPress,
}: {
  icon: ReactNode;
  title: string;
  detail: string;
  typed: string;
  end?: ReactNode;
  onPress: () => void;
}) {
  const { colours } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.row, { opacity: pressed ? 0.7 : 1 }]}
    >
      <View style={[styles.icon, { backgroundColor: colours.card }]}>{icon}</View>
      <View style={{ flex: 1, gap: 1 }}>
        <Text weight={600} size={18}>
          <Marked text={title} typed={typed} />
        </Text>
        <Text size={15} colour={colours.muted} numberOfLines={2}>
          {detail}
        </Text>
      </View>
      {end ?? <ChevronRight size={20} color={colours.muted} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  title: { paddingTop: 14, paddingBottom: 10 },
  row: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 56, marginBottom: 8 },
  icon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  empty: { textAlign: "center", paddingTop: 40, lineHeight: 23 },
  note: { paddingTop: 16, lineHeight: 21 },
});
