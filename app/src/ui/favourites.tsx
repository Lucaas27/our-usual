import { useRouter } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { addressToTellApart, photosOf, type Place, usePlaces } from "../places";
import { useTheme } from "../theme";
import { Drawing } from "./drawing";
import { Photo } from "./photo";
import { ScoreCup } from "./score-cup";
import { Text } from "./text";

const best = 124;

/** The three places with the best scores, served on plates, with the best one largest. */
export function Favourites() {
  const { colours } = useTheme();
  const [first, second, third] = usePlaces();
  if (!first) {
    return (
      <Text colour={colours.muted} style={{ lineHeight: 24 }}>
        The places you score highest show here, once you’ve logged a visit.
      </Text>
    );
  }
  // The best one goes in the middle, as soon as there are three.
  const served = third ? [second!, first, third] : second ? [first, second] : [first];
  return (
    <View style={styles.table}>
      {served.map((place) => (
        <Plate key={place.id} place={place} size={place === first ? best : 100} />
      ))}
    </View>
  );
}

function Plate({ place, size }: { place: Place; size: number }) {
  const { colours } = useTheme();
  const router = useRouter();
  const [photo] = photosOf(place);
  const inside = { width: size - 14, height: size - 14, borderRadius: size / 2 };
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[place.name, addressToTellApart(place), `${place.score} out of 10`]
        .filter(Boolean)
        .join(", ")}
      onPress={() => router.push({ pathname: "/place/[id]", params: { id: place.id } })}
      style={({ pressed }) => [styles.place, { width: size, opacity: pressed ? 0.8 : 1 }]}
    >
      <View
        style={[
          styles.plate,
          {
            // Smaller plates start lower, so that all the names line up.
            marginTop: best - size,
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: colours.saucer,
          },
        ]}
      >
        {photo ? (
          <Photo name={photo} kind={place.kind} style={inside} />
        ) : (
          <Drawing kind={place.kind} style={inside} />
        )}
        <View style={[styles.cup, { backgroundColor: colours.background }]}>
          <ScoreCup score={place.score} size={46} />
        </View>
      </View>
      <Text
        weight={600}
        size={15}
        numberOfLines={2}
        maxFontSizeMultiplier={1.3}
        style={{ textAlign: "center" }}
      >
        {place.name}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  table: { flexDirection: "row", justifyContent: "space-evenly", alignItems: "flex-start" },
  place: { gap: 22, alignItems: "center" },
  plate: { alignItems: "center", justifyContent: "center" },
  // Rests on the plate's edge.
  cup: { position: "absolute", bottom: -18, padding: 4, borderRadius: 27 },
});
