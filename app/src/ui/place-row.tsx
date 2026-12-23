import { Link } from "expo-router";
import { type DimensionValue, Pressable, View } from "react-native";
import { addressToTellApart, dayName, photosOf, type Place } from "../places";
import { useTheme } from "../theme";
import { Drawing } from "./drawing";
import { Photo } from "./photo";
import { ScoreCup } from "./score-cup";
import { Text } from "./text";

function Details({ place, large }: { place: Place; large?: boolean }) {
  const { colours } = useTheme();
  const address = addressToTellApart(place);
  return (
    <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 12 }}>
      <View style={{ flex: 1, gap: 3 }}>
        <Text weight={large ? 700 : 600} size={large ? 21 : 17}>
          {place.name}
        </Text>
        <Text size={15} colour={colours.muted}>
          {place.kind}, {dayName(place.visits[0].visitedOn)}
        </Text>
        {address ? (
          <Text size={15} colour={colours.muted}>
            {address}
          </Text>
        ) : null}
      </View>
      <ScoreCup score={place.score} size={large ? 56 : 44} />
    </View>
  );
}

/** The best photo, or a drawing until there is one. */
export function Picture({
  place,
  style,
}: {
  place: Place;
  style: { width?: DimensionValue; height: number; borderRadius: number };
}) {
  const [best] = photosOf(place);
  return best ? <Photo name={best} style={style} /> : <Drawing kind={place.kind} style={style} />;
}

export function PlaceRow({ place }: { place: Place }) {
  return (
    <Link href={{ pathname: "/place/[id]", params: { id: place.id } }} asChild>
      <Pressable
        accessibilityRole="button"
        style={{ flexDirection: "row", alignItems: "center", gap: 14 }}
      >
        <Picture place={place} style={{ width: 72, height: 72, borderRadius: 20 }} />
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
        <Picture place={place} style={{ height: 214, borderRadius: 28 }} />
        <View style={{ flexDirection: "row" }}>
          <Details place={place} large />
        </View>
      </Pressable>
    </Link>
  );
}
