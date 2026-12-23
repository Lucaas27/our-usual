import { useLocalSearchParams, useRouter } from "expo-router";
import { ChevronLeft, Navigation, Plus } from "lucide-react-native";
import { Linking, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { bestScore, type Place, places } from "../../places";
import { useTheme } from "../../theme";
import { Button, RoundButton } from "../../ui/button";
import { Drawing } from "../../ui/drawing";
import { ScoreCup } from "../../ui/score-cup";
import { Text } from "../../ui/text";

export default function PlaceScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colours } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const place = places.find((candidate) => candidate.id === id);
  // A link can open this screen with nothing behind it, so Back needs somewhere to go.
  const goBack = () => (router.canGoBack() ? router.back() : router.replace("/"));
  return (
    <View style={{ flex: 1, backgroundColor: colours.background }}>
      {place ? (
        <PlaceDetails place={place} />
      ) : (
        <View style={styles.missing}>
          <Text accessibilityRole="header" weight={700} size={24}>
            This place isn’t on your list
          </Text>
        </View>
      )}
      <View style={{ position: "absolute", left: 16, top: insets.top + 4 }}>
        <RoundButton label="Back" icon={ChevronLeft} tone="float" onPress={goBack} />
      </View>
    </View>
  );
}

function PlaceDetails({ place }: { place: Place }) {
  const { colours } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const score = bestScore(place);
  const count = place.visits.length;
  const [longitude, latitude] = place.position;
  return (
    <>
      <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
        <Drawing place={place} style={{ height: 322 }} />
        <View style={[styles.sheet, { backgroundColor: colours.background }]}>
          <View style={{ gap: 5 }}>
            <Text accessibilityRole="header" weight={700} size={30}>
              {place.name}
            </Text>
            <Text colour={colours.muted}>
              {place.kind} in {place.area}
            </Text>
          </View>
          {score === undefined ? (
            <Text weight={500}>You want to try this one.</Text>
          ) : (
            <>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                <ScoreCup score={score} size={68} />
                <View style={{ gap: 2 }}>
                  <Text weight={600} size={17}>
                    Your best score
                  </Text>
                  <Text size={14} colour={colours.muted}>
                    {count} {count === 1 ? "visit" : "visits"}
                  </Text>
                </View>
              </View>
              <Text accessibilityRole="header" weight={600} size={20}>
                Visits
              </Text>
              {place.visits.map((visit) => (
                <View key={visit.date} style={{ flexDirection: "row", gap: 12 }}>
                  <View style={{ flex: 1, gap: 3 }}>
                    <Text weight={600}>{visit.date}</Text>
                    {visit.note ? <Text colour={colours.muted}>{visit.note}</Text> : null}
                  </View>
                  <ScoreCup score={visit.score} />
                </View>
              ))}
            </>
          )}
        </View>
      </ScrollView>
      <View
        style={[
          styles.actions,
          { backgroundColor: colours.card, paddingBottom: Math.max(insets.bottom, 14) },
        ]}
      >
        <Button
          label="Directions"
          icon={Navigation}
          tone="float"
          height={54}
          style={{ flex: 1 }}
          onPress={() =>
            void Linking.openURL(`https://maps.apple.com/?daddr=${latitude},${longitude}`)
          }
        />
        <Button
          label="Log a visit"
          icon={Plus}
          height={54}
          style={{ flex: 1 }}
          onPress={() => router.push("/log")}
        />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  missing: { flex: 1, justifyContent: "center", padding: 20 },
  sheet: {
    marginTop: -28,
    paddingTop: 26,
    paddingHorizontal: 20,
    gap: 20,
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
  },
  actions: { flexDirection: "row", gap: 10, paddingTop: 14, paddingHorizontal: 20 },
});
