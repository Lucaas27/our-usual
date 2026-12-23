import { useRouter } from "expo-router";
import { MapPin, Plus } from "lucide-react-native";
import { Linking, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../theme";
import { Button } from "./button";

/** The bar at the bottom of a place's page. */
export function PlaceActions({ place }: { place: { id: string; name: string } }) {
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
        onPress={() =>
          void Linking.openURL(`https://maps.apple.com/?q=${encodeURIComponent(place.name)}`)
        }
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
