import { Link } from "expo-router";
import { type DimensionValue, Pressable, View } from "react-native";
import { addressToTellApart, dateName, photosOf, type Place } from "../places";
import { useTheme } from "../theme";
import { Drawing } from "./drawing";
import { Photo } from "./photo";
import { ScoreCup } from "./score-cup";
import { Text } from "./text";

/** The kind of place and when you were last there. */
export const placeLine = (place: Place) => `${place.kind}, ${dateName(place.visits[0].visitedOn)}`;

/** The best photo, or a drawing until there is one. */
function Picture({
  place,
  style,
}: {
  place: Place;
  style: { width?: DimensionValue; height: number; borderRadius: number };
}) {
  const [best] = photosOf(place);
  return best ? (
    <Photo name={best} kind={place.kind} style={style} />
  ) : (
    <Drawing kind={place.kind} style={style} />
  );
}

export function PlaceRow({ place }: { place: Place }) {
  const { colours } = useTheme();
  const address = addressToTellApart(place);
  return (
    <Link href={{ pathname: "/place/[id]", params: { id: place.id } }} asChild>
      <Pressable
        accessibilityRole="button"
        style={{ flexDirection: "row", alignItems: "center", gap: 14 }}
      >
        <Picture place={place} style={{ width: 84, height: 84, borderRadius: 18 }} />
        <View style={{ flex: 1, gap: 3 }}>
          <Text weight={600} size={18}>
            {place.name}
          </Text>
          <Text size={15} colour={colours.muted}>
            {placeLine(place)}
          </Text>
          {address ? (
            <Text size={15} colour={colours.muted}>
              {address}
            </Text>
          ) : null}
        </View>
        <ScoreCup score={place.score} size={48} />
      </Pressable>
    </Link>
  );
}
