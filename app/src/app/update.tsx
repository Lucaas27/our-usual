import { useRouter } from "expo-router";
import { Download } from "lucide-react-native";
import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useProfile } from "../account";
import { useTotals } from "../places";
import { useTheme } from "../theme";
import { Button } from "../ui/button";
import { PhotoWall } from "../ui/photo-wall";
import { RimWithSeat, StatusBarOverPicture } from "../ui/rim";
import { Text } from "../ui/text";
import { openUpdate } from "../version";

/** Opens over the app, once each time it starts, when the server no longer supports this version. */
export default function UpdateScreen() {
  const { colours } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const isSignedIn = useProfile() !== undefined;
  const { photos } = useTotals();
  return (
    <View style={{ flex: 1, backgroundColor: colours.background }}>
      <StatusBarOverPicture isPast={false} />
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={{ flexGrow: 1, paddingBottom: Math.max(insets.bottom, 20) }}
      >
        <RimWithSeat
          height={insets.top + 270}
          picture={<PhotoWall />}
          shaded={photos > 0}
          seat={
            <View style={[styles.seat, { backgroundColor: colours.accent }]}>
              <Download size={38} color={colours.onAccent} strokeWidth={2.4} />
            </View>
          }
        />
        <View style={styles.body}>
          <Text accessibilityRole="header" weight={600} size={30} style={{ lineHeight: 35 }}>
            Time to update TasteDiary
          </Text>
          <Text colour={colours.muted} style={{ lineHeight: 24, flexGrow: 1 }}>
            {isSignedIn
              ? "This version is too old to reach your account. Your diary is safe on this phone. You can still read it and log visits, and they go to your account after you update."
              : "This version is too old to find places. Your diary is safe on this phone. You can still read it and log visits."}
          </Text>
          <Button
            label="Update"
            onPress={() => void openUpdate()}
            style={{ borderRadius: 18, marginTop: 24 }}
          />
          <Button
            label="Open my diary"
            tone="card"
            // Back to where they were, which may be a visit they were writing.
            onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
            style={{ borderRadius: 18 }}
          />
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  seat: { width: 84, height: 84, borderRadius: 42, alignItems: "center", justifyContent: "center" },
  body: { flex: 1, gap: 10, paddingHorizontal: 20, paddingTop: 8 },
});
