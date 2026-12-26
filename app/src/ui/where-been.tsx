import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { askDiary } from "../diary-ask";
import { countOf, listed, type Place } from "../places";
import { useTheme } from "../theme";
import { type Circle, circleName, drawTowns, type TownBeen, townsBeen } from "../towns-been";
import { BaseMap, MapCredit } from "./base-map";
import { Button } from "./button";
import { ScoreCup } from "./score-cup";
import { Text } from "./text";

/** The list starts with this many. */
const fewTowns = 5;
const mapHeight = 300;

/** The towns this person has been to, on a map and in a list. Each opens on the diary's own map. */
export function WhereBeen({ places }: { places: Place[] }) {
  const { colours } = useTheme();
  const router = useRouter();
  const { towns, elsewhere } = useMemo(() => townsBeen(places), [places]);
  const [isLong, setIsLong] = useState(false);
  const open = (chosen: TownBeen[]) => {
    askDiary({ towns: chosen.map(({ id }) => id) });
    router.navigate("/");
  };
  if (towns.length === 0) return null;
  return (
    <View style={{ gap: 14 }}>
      <View style={{ gap: 2 }}>
        <Text accessibilityRole="header" weight={600} size={20}>
          Where you’ve been
        </Text>
        <Text size={15} colour={colours.muted}>
          {countOf(towns.length, "town")}, {countOf(places.length - elsewhere, "place")}
        </Text>
      </View>
      {/* Another set of towns needs another view. */}
      <TownsMap key={towns.map(({ id }) => id).join("|")} towns={towns} onOpen={open} />
      <View>
        {(isLong ? towns : towns.slice(0, fewTowns)).map((town, index) => (
          <Town key={town.id} town={town} isFirst={index === 0} onPress={() => open([town])} />
        ))}
      </View>
      {towns.length > fewTowns && !isLong ? (
        <Button
          label={`Show all ${towns.length} towns`}
          tone="card"
          height={48}
          onPress={() => setIsLong(true)}
          style={{ borderRadius: 14 }}
        />
      ) : null}
      {elsewhere > 0 ? (
        <Text size={14} colour={colours.muted}>
          {elsewhere === 1
            ? "1 more place isn’t in a town the app knows."
            : `${elsewhere} more places aren’t in a town the app knows.`}
        </Text>
      ) : null}
    </View>
  );
}

function Town({
  town: { name, places },
  isFirst,
  onPress,
}: {
  town: TownBeen;
  isFirst: boolean;
  onPress: () => void;
}) {
  const { colours } = useTheme();
  const [best] = places;
  const text =
    places.length === 1 ? best.name : `${countOf(places.length, "place")}, best is ${best.name}`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${text}, ${best.score} out of 10`}
      accessibilityHint="Opens it on your map"
      onPress={onPress}
      style={({ pressed }) => [
        styles.town,
        { borderColor: colours.card, borderTopWidth: isFirst ? 0 : 1, opacity: pressed ? 0.8 : 1 },
      ]}
    >
      <View style={{ flex: 1 }}>
        <Text weight={600} size={17}>
          {name}
        </Text>
        <Text size={15} colour={colours.muted}>
          {text}
        </Text>
      </View>
      <ScoreCup score={best.score} size={44} />
    </Pressable>
  );
}

/** Doesn't move, so that a finger on it scrolls the page. */
function TownsMap({ towns, onOpen }: { towns: TownBeen[]; onOpen: (towns: TownBeen[]) => void }) {
  const { colours } = useTheme();
  const router = useRouter();
  const width = useWindowDimensions().width - 40;
  const [failed, setFailed] = useState(false);
  const { centre, zoom, circles } = useMemo(
    () => drawTowns(towns, { width, height: mapHeight }),
    [towns, width],
  );
  return (
    <View style={[styles.map, { width, backgroundColor: colours.card }]}>
      <BaseMap
        isStill
        start={{ center: [centre.longitude, centre.latitude], zoom }}
        onFailed={setFailed}
      />
      {failed ? null : (
        <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
          {circles.map((circle) => (
            <TownCircle
              key={circle.towns[0].id}
              circle={circle}
              onPress={() => onOpen(circle.towns)}
            />
          ))}
        </View>
      )}
      <MapCredit bottom={8} onPress={() => router.push("/credits")} />
    </View>
  );
}

function TownCircle({ circle, onPress }: { circle: Circle; onPress: () => void }) {
  const { colours } = useTheme();
  const { towns, places, x, y, size, label } = circle;
  return (
    <>
      {label ? (
        <Text
          accessible={false}
          accessibilityElementsHidden
          weight={600}
          size={14}
          maxFontSizeMultiplier={1}
          numberOfLines={1}
          style={[
            styles.name,
            label,
            {
              textAlign:
                label.left > x ? "left" : label.left + label.width < x ? "right" : "center",
              textShadowColor: colours.background,
            },
          ]}
        >
          {circleName(circle)}
        </Text>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${listed(towns.map(({ name }) => name))}, ${countOf(places, "place")}`}
        accessibilityHint="Opens it on your map"
        hitSlop={Math.max(0, (44 - size) / 2)}
        onPress={onPress}
        style={({ pressed }) => [
          styles.circle,
          {
            left: x - size / 2,
            top: y - size / 2,
            width: size,
            height: size,
            borderRadius: size / 2,
            borderColor: colours.pinSaucer,
            backgroundColor: colours.accent,
            opacity: pressed ? 0.8 : 1,
          },
        ]}
      >
        <Text weight={700} size={15} colour={colours.onAccent} maxFontSizeMultiplier={1}>
          {places}
        </Text>
      </Pressable>
    </>
  );
}

const styles = StyleSheet.create({
  map: { height: mapHeight, borderRadius: 24, overflow: "hidden" },
  circle: { position: "absolute", borderWidth: 4, alignItems: "center", justifyContent: "center" },
  name: {
    position: "absolute",
    height: 20,
    lineHeight: 20,
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 4,
  },
  town: { minHeight: 68, paddingVertical: 12, flexDirection: "row", alignItems: "center", gap: 14 },
});
