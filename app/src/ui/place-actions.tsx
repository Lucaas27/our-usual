import { useRouter } from "expo-router";
import { MapPin, Plus } from "lucide-react-native";
import { Linking, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { PlaceInfo } from "../places";
import { useTheme } from "../theme";
import { Button } from "./button";

/** With a position, Apple Maps puts a pin there with this name. Without one, it searches. */
function mapsLink({ name, position }: PlaceInfo) {
  const spot = position ? `&ll=${position.latitude},${position.longitude}` : "";
  return `https://maps.apple.com/?q=${encodeURIComponent(name)}${spot}`;
}

/** The bar at the bottom of a place's page. */
export function PlaceActions({ place }: { place: PlaceInfo & { id: string } }) {
  const { colours } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  return (
    <View
      style={{
        flexDirection: "row",
        gap: 10,
        paddingTop: 14,
        paddingHorizontal: 20,
        paddingBottom: Math.max(insets.bottom, 14),
        backgroundColor: colours.card,
      }}
    >
      <Button
        label="Find on map"
        icon={MapPin}
        tone="float"
        height={54}
        style={{ flex: 1 }}
        onPress={() => void Linking.openURL(mapsLink(place))}
      />
      <Button
        label="Log a visit"
        icon={Plus}
        height={54}
        style={{ flex: 1 }}
        onPress={() => router.push({ pathname: "/log", params: { placeId: place.id } })}
      />
    </View>
  );
}
