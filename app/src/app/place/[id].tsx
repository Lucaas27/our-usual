import { useLocalSearchParams, useRouter } from "expo-router";
import { ChevronLeft } from "lucide-react-native";
import { useState } from "react";
import {
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  dayName,
  photosOf,
  type Place,
  toPounds,
  usePlaces,
  useWants,
  type Visit,
} from "../../places";
import { useTheme } from "../../theme";
import { RoundButton } from "../../ui/button";
import { Drawing } from "../../ui/drawing";
import { Photo } from "../../ui/photo";
import { PlaceActions } from "../../ui/place-actions";
import { ScoreCup } from "../../ui/score-cup";
import { Text } from "../../ui/text";
import { WantDetails } from "../../ui/want-details";

export default function PlaceScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colours } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const savedPlace = usePlaces().find((candidate) => candidate.id === id);
  const savedWant = useWants().find((candidate) => candidate.id === id);
  // Keeps the page as it was while it slides away after being removed.
  const [last, setLast] = useState({ place: savedPlace, want: savedWant });
  const saved = savedPlace ?? savedWant;
  if (saved && saved !== (last.place ?? last.want)) {
    setLast({ place: savedPlace, want: savedWant });
  }
  const { place, want } = saved ? { place: savedPlace, want: savedWant } : last;
  // A link can open this screen with nothing behind it, so Back needs somewhere to go.
  const goBack = () => (router.canGoBack() ? router.back() : router.replace("/"));
  return (
    <View style={{ flex: 1, backgroundColor: colours.background }}>
      {place ? (
        <PlaceDetails place={place} />
      ) : want ? (
        <WantDetails want={want} onRemoved={goBack} />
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
  const count = place.visits.length;
  return (
    <>
      <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
        <PlacePictures place={place} />
        <View style={[styles.sheet, { backgroundColor: colours.background }]}>
          <View style={{ gap: 5 }}>
            <Text accessibilityRole="header" weight={700} size={30}>
              {place.name}
            </Text>
            <Text colour={colours.muted}>{place.kind}</Text>
            {place.address ? <Text colour={colours.muted}>{place.address}</Text> : null}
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
      <PlaceActions place={place} />
    </>
  );
}

function PlacePictures({ place }: { place: Place }) {
  const [shown, setShown] = useState(0);
  const { colours } = useTheme();
  const { width } = useWindowDimensions();
  const photos = photosOf(place);
  const count = photos.length;
  if (count === 0) return <Drawing kind={place.kind} style={{ height: 322 }} />;
  return (
    <View>
      <FlatList
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        data={photos}
        keyExtractor={(name) => name}
        getItemLayout={(_, index) => ({ length: width, offset: width * index, index })}
        onScroll={({ nativeEvent }) => setShown(Math.round(nativeEvent.contentOffset.x / width))}
        renderItem={({ item, index }) => (
          <Photo
            name={item}
            label={`Photo ${index + 1} of ${count}`}
            style={{ width, height: 322 }}
          />
        )}
      />
      {count > 1 ? (
        <View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[styles.counter, { backgroundColor: colours.float }]}
        >
          <Text size={14} weight={600}>
            {Math.min(Math.max(shown, 0), count - 1) + 1} of {count}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

/** "Sam", "Sam and Priya", or "Sam, Priya and Mum". */
const listed = (names: string[]) =>
  names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

function VisitRow({ visit }: { visit: Visit }) {
  const { colours } = useTheme();
  const router = useRouter();
  const had = [
    ...visit.dishes,
    visit.pricePence === undefined ? undefined : toPounds(visit.pricePence),
  ]
    .filter(Boolean)
    .join(", ");
  return (
    <View style={{ flexDirection: "row", gap: 12 }}>
      <View style={{ flex: 1, gap: 3 }}>
        <Text weight={600}>{dayName(visit.visitedOn)}</Text>
        {had ? <Text>{had}</Text> : null}
        {visit.people.length > 0 ? (
          <Text colour={colours.muted}>With {listed(visit.people)}</Text>
        ) : null}
        {visit.note ? <Text colour={colours.muted}>{visit.note}</Text> : null}
        {visit.wouldGoBack === undefined ? null : (
          <Text size={15} colour={colours.muted}>
            {visit.wouldGoBack ? "Would go back" : "Wouldn’t go back"}
          </Text>
        )}
        {visit.photos.length > 0 ? (
          <View style={styles.visitPhotos}>
            {visit.photos.map((name, index) => (
              <Photo
                key={name}
                name={name}
                label={`Photo ${index + 1} from this visit`}
                style={{ width: 72, height: 72, borderRadius: 20 }}
              />
            ))}
          </View>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Edit visit, ${dayName(visit.visitedOn)}`}
          onPress={() => router.push({ pathname: "/visit/[id]", params: { id: visit.id } })}
          style={styles.edit}
        >
          <Text size={15} weight={600} colour={colours.accent}>
            Edit
          </Text>
        </Pressable>
      </View>
      <ScoreCup score={visit.score} />
    </View>
  );
}

const styles = StyleSheet.create({
  missing: { flex: 1, justifyContent: "center", padding: 20 },
  counter: {
    position: "absolute",
    right: 16,
    bottom: 42,
    minHeight: 30,
    paddingHorizontal: 12,
    borderRadius: 15,
    justifyContent: "center",
  },
  visitPhotos: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 7 },
  edit: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
  sheet: {
    marginTop: -28,
    paddingTop: 26,
    paddingHorizontal: 20,
    gap: 20,
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
  },
});
