import { useRouter } from "expo-router";
import { MapPin, Plus } from "lucide-react-native";
import { Linking, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { openLink } from "../link";
import type { PlaceInfo } from "../places";
import { useTheme } from "../theme";
import { Button } from "./button";
import { Fade } from "./rim";

/** Google Maps if it's on the phone, and Apple Maps if not. */
export async function openInMaps({ name, address, position }: PlaceInfo) {
  const spot = position && `${position.latitude},${position.longitude}`;
  // The phone answers only for the apps named in `app.json`.
  const hasGoogle = await Linking.canOpenURL("comgooglemaps://").catch(() => false);
  if (hasGoogle) {
    // The address tells branches of a chain apart. The position only says where to look.
    const query = encodeURIComponent([name, address].filter(Boolean).join(", "));
    const near = spot ? `&center=${spot}&zoom=17` : "";
    await openLink(`comgooglemaps://?q=${query}${near}`, "The map");
    return;
  }
  // With a position, Apple Maps puts a pin there with this name. Without one, it searches.
  const pin = spot ? `&ll=${spot}` : "";
  await openLink(`https://maps.apple.com/?q=${encodeURIComponent(name)}${pin}`, "The map");
}

/** How much room a page needs to leave for the buttons at the bottom. */
export const actionsHeight = 130;

/** The buttons at the bottom of a place's page. */
export function PlaceActions({ place }: { place: PlaceInfo & { id: string } }) {
  const { colours } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  return (
    <View
      pointerEvents="box-none"
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: 0,
        flexDirection: "row",
        gap: 10,
        paddingTop: 48,
        paddingHorizontal: 20,
        paddingBottom: Math.max(insets.bottom, 14),
      }}
    >
      <Fade />
      <Button
        label="Log a visit"
        icon={Plus}
        style={{ flex: 1, borderRadius: 18 }}
        onPress={() => router.push({ pathname: "/log", params: { placeId: place.id } })}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Find on map"
        onPress={() => void openInMaps(place)}
        style={({ pressed }) => ({
          width: 56,
          minHeight: 56,
          borderRadius: 18,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: colours.card,
          opacity: pressed ? 0.8 : 1,
        })}
      >
        <MapPin size={22} color={colours.ink} />
      </Pressable>
    </View>
  );
}
