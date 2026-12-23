import { Link } from "expo-router";
import { Pressable, View } from "react-native";
import { bestScore, type Place } from "../places";
import { useTheme } from "../theme";
import { Drawing } from "./drawing";
import { ScoreCup } from "./score-cup";
import { Text } from "./text";

function Details({ place, large }: { place: Place; large?: boolean }) {
  const { colours } = useTheme();
  const score = bestScore(place);
  return (
    <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 12 }}>
      <View style={{ flex: 1, gap: 3 }}>
        <Text weight={large ? 700 : 600} size={large ? 21 : 17}>
          {place.name}
        </Text>
        <Text size={15} colour={colours.muted}>
          {place.kind}, {place.area}
        </Text>
      </View>
      {score === undefined ? null : <ScoreCup score={score} size={large ? 56 : 44} />}
    </View>
  );
}

export function PlaceRow({ place }: { place: Place }) {
  return (
    <Link href={{ pathname: "/place/[id]", params: { id: place.id } }} asChild>
      <Pressable
        accessibilityRole="button"
        style={{ flexDirection: "row", alignItems: "center", gap: 14 }}
      >
        <Drawing place={place} style={{ width: 72, height: 72, borderRadius: 20 }} />
        <Details place={place} />
      </Pressable>
    </Link>
  );
}

/** The top place gets the big picture. */
export function PlaceCard({ place }: { place: Place }) {
  return (
    <Link href={{ pathname: "/place/[id]", params: { id: place.id } }} asChild>
      <Pressable accessibilityRole="button" style={{ gap: 12 }}>
        <Drawing place={place} style={{ height: 214, borderRadius: 28 }} />
        <View style={{ flexDirection: "row" }}>
          <Details place={place} large />
        </View>
      </Pressable>
    </Link>
  );
}
