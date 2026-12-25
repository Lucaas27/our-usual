import { useLocalSearchParams, useRouter } from "expo-router";
import { ChevronLeft } from "lucide-react-native";
import { useState } from "react";
import { FlatList, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  capital,
  countOf,
  dateName,
  dishesAt,
  photosOf,
  type Place,
  usePlaces,
  useWants,
} from "../../places";
import { onPicture, useTheme } from "../../theme";
import { KindPicture } from "../../ui/kind-picture";
import { KindTitle } from "../../ui/kind-title";
import { Photo } from "../../ui/photo";
import { actionsHeight, PlaceActions } from "../../ui/place-actions";
import {
  PictureButton,
  RimWithSeat,
  SideFact,
  StatusBarOverPicture,
  usePastPicture,
} from "../../ui/rim";
import { ScoreCup } from "../../ui/score-cup";
import { Text } from "../../ui/text";
import { VisitTimeline } from "../../ui/visit-timeline";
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
        <PictureButton label="Back" onPress={goBack}>
          <ChevronLeft size={22} color={onPicture.ink} />
        </PictureButton>
      </View>
    </View>
  );
}

function PlaceDetails({ place }: { place: Place }) {
  const { colours } = useTheme();
  const insets = useSafeAreaInsets();
  const { visits } = place;
  const height = insets.top + 310;
  const { isPast, onScroll } = usePastPicture(height);
  const hasPhotos = photosOf(place).length > 0;
  const dishes = dishesAt(place).slice(0, 8);
  return (
    <>
      <StatusBarOverPicture isPast={isPast} />
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        onScroll={onScroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + actionsHeight }}
      >
        <RimWithSeat
          height={height}
          picture={
            hasPhotos ? (
              <Photos place={place} height={height + 60} />
            ) : (
              <KindPicture kind={place.kind} top={insets.top - 42} scale={1.1} />
            )
          }
          shaded={hasPhotos}
          seat={<ScoreCup score={place.score} size={92} />}
          left={
            <SideFact
              label="First visit"
              value={capital(dateName(visits.at(-1)!.visitedOn, "short"))}
            />
          }
          right={
            <SideFact
              end
              label="Last visit"
              value={capital(dateName(visits[0].visitedOn, "short"))}
            />
          }
        >
          <KindTitle place={place} />
        </RimWithSeat>
        <Text size={14} colour={colours.muted} style={{ textAlign: "center" }}>
          {countOf(visits.length, "visit")}
        </Text>
        <View style={styles.body}>
          {dishes.length > 0 && visits.length > 1 ? (
            <View style={{ gap: 12 }}>
              <Text accessibilityRole="header" weight={600} size={20}>
                What you ordered
              </Text>
              <View style={styles.dishes}>
                {dishes.map(({ name, times }, index) => {
                  // The usual, once there is one.
                  const isTop = index === 0 && times > 1;
                  const colour = isTop ? colours.onAccent : colours.ink;
                  return (
                    <View
                      key={name}
                      accessible
                      accessibilityLabel={`${name}, ${countOf(times, "time")}`}
                      style={[
                        styles.dish,
                        { backgroundColor: isTop ? colours.accent : colours.card },
                      ]}
                    >
                      <Text weight={600} size={15} colour={colour} style={{ flexShrink: 1 }}>
                        {name}
                      </Text>
                      <Text weight={500} size={15} colour={colour} style={{ opacity: 0.75 }}>
                        {times}
                      </Text>
                    </View>
                  );
                })}
              </View>
            </View>
          ) : null}
          <View>
            <Text accessibilityRole="header" weight={600} size={20} style={{ marginBottom: 16 }}>
              Your visits
            </Text>
            <VisitTimeline place={place} />
          </View>
        </View>
      </ScrollView>
      <PlaceActions place={place} />
    </>
  );
}

/** Every photo of the place, one at a time. */
function Photos({ place, height }: { place: Place; height: number }) {
  const [shown, setShown] = useState(0);
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const photos = photosOf(place);
  const count = photos.length;
  return (
    <View style={{ flex: 1 }}>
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
            kind={place.kind}
            label={`Photo ${index + 1} of ${count}`}
            style={{ width, height }}
          />
        )}
      />
      {count > 1 ? (
        <View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[styles.counter, { top: insets.top + 11 }]}
        >
          <Text size={14} weight={600} colour={onPicture.ink}>
            {Math.min(Math.max(shown, 0), count - 1) + 1} of {count}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  missing: { flex: 1, justifyContent: "center", padding: 20 },
  body: { paddingHorizontal: 20, paddingTop: 26, gap: 32 },
  dishes: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  dish: {
    minHeight: 38,
    maxWidth: "100%",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  counter: {
    position: "absolute",
    right: 16,
    minHeight: 30,
    paddingHorizontal: 12,
    borderRadius: 15,
    justifyContent: "center",
    backgroundColor: onPicture.button,
  },
});
