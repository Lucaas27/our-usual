import { useLocalSearchParams, useRouter } from "expo-router";
import { ChevronLeft, MapPin, Plus } from "lucide-react-native";
import { Linking, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { dayName, type Place, toPounds, usePlaces, type Visit } from "../../places";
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
  const place = usePlaces().find((candidate) => candidate.id === id);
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
  const count = place.visits.length;
  return (
    <>
      <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
        <Drawing kind={place.kind} style={{ height: 322 }} />
        <View style={[styles.sheet, { backgroundColor: colours.background }]}>
          <View style={{ gap: 5 }}>
            <Text accessibilityRole="header" weight={700} size={30}>
              {place.name}
            </Text>
            <Text colour={colours.muted}>{place.kind}</Text>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <ScoreCup score={place.score} size={68} />
            <View style={{ gap: 2 }}>
              <Text weight={600} size={17}>
                {count === 1 ? "Your score" : "Your average score"}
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
            <VisitRow key={visit.id} visit={visit} />
          ))}
        </View>
      </ScrollView>
      <View
        style={[
          styles.actions,
          { backgroundColor: colours.card, paddingBottom: Math.max(insets.bottom, 14) },
        ]}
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
    </>
  );
}

function VisitRow({ visit }: { visit: Visit }) {
  const { colours } = useTheme();
  const had = [visit.had, visit.pricePence === undefined ? undefined : toPounds(visit.pricePence)]
    .filter(Boolean)
    .join(", ");
  return (
    <View style={{ flexDirection: "row", gap: 12 }}>
      <View style={{ flex: 1, gap: 3 }}>
        <Text weight={600}>{dayName(visit.visitedOn)}</Text>
        {had ? <Text>{had}</Text> : null}
        {visit.note ? <Text colour={colours.muted}>{visit.note}</Text> : null}
        {visit.wouldGoBack === undefined ? null : (
          <Text size={15} colour={colours.muted}>
            {visit.wouldGoBack ? "Would go back" : "Wouldn’t go back"}
          </Text>
        )}
      </View>
      <ScoreCup score={visit.score} />
    </View>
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
