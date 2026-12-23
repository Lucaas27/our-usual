import { Camera, Map, Marker } from "@maplibre/maplibre-react-native";
import { useRouter } from "expo-router";
import { Bookmark } from "lucide-react-native";
import { Pressable, StyleSheet, View } from "react-native";
import { bestScore, type Place } from "../places";
import { useTheme } from "../theme";
import { ScoreCup } from "./score-cup";

const manchester: [number, number] = [-2.2426, 53.4808];

export function PlacesMap({ places }: { places: Place[] }) {
  const { colours, isDark } = useTheme();
  const router = useRouter();
  return (
    <Map
      style={StyleSheet.absoluteFill}
      mapStyle={`https://tiles.openfreemap.org/styles/${isDark ? "dark" : "positron"}`}
      logo={false}
      attribution={false}
      compass={false}
    >
      <Camera initialViewState={{ center: manchester, zoom: 13 }} />
      {places.map((place) => {
        const score = bestScore(place);
        return (
          <Marker key={place.id} lngLat={place.position}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                score === undefined
                  ? `${place.name}, want to try`
                  : `${place.name}, ${score} out of 10`
              }
              onPress={() => router.push({ pathname: "/place/[id]", params: { id: place.id } })}
            >
              {score === undefined ? (
                <View style={[styles.pin, { backgroundColor: colours.highlight }]}>
                  <Bookmark size={20} color={colours.onHighlight} strokeWidth={2.5} />
                </View>
              ) : (
                <ScoreCup score={score} size={52} />
              )}
            </Pressable>
          </Marker>
        );
      })}
    </Map>
  );
}

const styles = StyleSheet.create({
  pin: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
});
