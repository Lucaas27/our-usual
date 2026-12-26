import { useRouter } from "expo-router";
import { Pencil } from "lucide-react-native";
import { useState } from "react";
import { Alert, Pressable, StyleSheet, View } from "react-native";
import { type Rating, ratingOf, ratingWords } from "../dish-ratings";
import {
  dayName,
  gapName,
  type Kind,
  listed,
  type Place,
  rateDish,
  toDate,
  today,
  toPounds,
  type Visit,
} from "../places";
import { useTheme } from "../theme";
import { Photo } from "./photo";
import { RatingMark } from "./rating-mark";
import { RatingSheet } from "./rating-sheet";
import { ScoreCup } from "./score-cup";
import { Text } from "./text";

/** Every visit to a place, newest first, on a line with the time between them. */
export function VisitTimeline({ place }: { place: Place }) {
  return place.visits.map((visit, index) => (
    <TimelineVisit
      key={visit.id}
      visit={visit}
      kind={place.kind}
      before={place.visits[index + 1]}
    />
  ));
}

function TimelineVisit({ visit, kind, before }: { visit: Visit; kind: Kind; before?: Visit }) {
  const { colours } = useTheme();
  const router = useRouter();
  const date = toDate(visit.visitedOn);
  const year = date.getFullYear();
  const about = [
    visit.people.length > 0 ? `With ${listed(visit.people)}` : undefined,
    visit.pricePence === undefined ? undefined : toPounds(visit.pricePence),
  ]
    .filter(Boolean)
    .join(", ");
  const isBare = visit.dishes.length === 0 && !about && !visit.note;
  return (
    <View style={{ flexDirection: "row", gap: 12 }}>
      <View accessible accessibilityLabel={dayName(visit.visitedOn)} style={styles.date}>
        <Text weight={600} size={22} maxFontSizeMultiplier={1.2}>
          {date.getDate()}
        </Text>
        <Text size={13} colour={colours.muted} maxFontSizeMultiplier={1.2}>
          {date.toLocaleDateString("en-GB", { month: "short" })}
        </Text>
        {year === toDate(today()).getFullYear() ? null : (
          <Text size={13} colour={colours.muted} maxFontSizeMultiplier={1}>
            {year}
          </Text>
        )}
      </View>
      <View style={{ width: 44 }}>
        {before ? <View style={[styles.line, { backgroundColor: colours.saucer }]} /> : null}
        <View style={[styles.dot, { backgroundColor: colours.background }]}>
          <ScoreCup score={visit.score} />
        </View>
      </View>
      <View style={{ flex: 1, paddingBottom: before ? 18 : 8 }}>
        <View style={{ flexDirection: "row", gap: 4 }}>
          <View style={{ flex: 1, gap: 3, paddingTop: 2 }}>
            {visit.dishes.length > 0 ? (
              <View style={styles.dishes}>
                {visit.dishes.map((dish, index) => (
                  // Two of the same dish are fine, and nothing else tells them apart.
                  <HadDish key={`${index} ${dish}`} dish={dish} visit={visit} />
                ))}
              </View>
            ) : null}
            {about ? (
              <Text size={15} colour={colours.muted}>
                {about}
              </Text>
            ) : null}
            {isBare ? (
              <Text size={15} colour={colours.muted} style={{ paddingTop: 9 }}>
                Only a score
              </Text>
            ) : null}
            {visit.note ? <Text style={{ marginTop: 3 }}>{visit.note}</Text> : null}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Edit visit, ${dayName(visit.visitedOn)}`}
            onPress={() => router.push({ pathname: "/visit/[id]", params: { id: visit.id } })}
            style={styles.edit}
          >
            <Pencil size={18} color={colours.muted} />
          </Pressable>
        </View>
        {visit.photos.length > 0 ? (
          <View style={styles.photos}>
            {visit.photos.map((name, index) => (
              <Photo
                key={name}
                name={name}
                kind={kind}
                label={`Photo ${index + 1} from this visit`}
                style={styles.photo}
              />
            ))}
          </View>
        ) : null}
        {before ? (
          <Text size={14} colour={colours.muted} style={{ marginTop: 16 }}>
            {gapName(visit.visitedOn, before.visitedOn)}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/** A dish on a saved visit. A tap says how it was, or changes that. */
function HadDish({ dish, visit }: { dish: string; visit: Visit }) {
  const { colours } = useTheme();
  const [isAsking, setIsAsking] = useState(false);
  const rating = ratingOf(visit.dishRatings, dish);
  const rate = (chosen?: Rating) => {
    setIsAsking(false);
    try {
      rateDish(visit.id, dish, chosen);
    } catch (error) {
      console.error(error);
      Alert.alert("That didn’t work", "Your rating wasn’t saved, so try again.");
    }
  };
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={rating ? `${dish}, ${ratingWords[rating]}` : `Rate ${dish}`}
        accessibilityHint={rating ? "Changes your rating" : undefined}
        onPress={() => setIsAsking(true)}
        // With large text, "Rate" goes below a long name and doesn't break it.
        style={[styles.dish, !rating && { flexWrap: "wrap" }]}
      >
        {rating ? (
          <View style={styles.mark}>
            <RatingMark rating={rating} size={17} colour={colours.accent} />
          </View>
        ) : null}
        <Text weight={600} size={17} style={{ flexShrink: 1 }}>
          {dish}
        </Text>
        {rating ? null : (
          <Text weight={600} size={15} colour={colours.accent}>
            Rate
          </Text>
        )}
      </Pressable>
      {isAsking ? (
        <RatingSheet dish={dish} rating={rating} onRate={rate} onClose={() => setIsAsking(false)} />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  // Lines tall enough for a finger, with the first one level with the score.
  dishes: { marginTop: -10 },
  dish: {
    minHeight: 44,
    paddingVertical: 4,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  mark: { width: 18, alignItems: "center" },
  date: { width: 34, alignItems: "center", paddingTop: 2 },
  line: { position: "absolute", left: 21, top: 0, bottom: 0, width: 2 },
  dot: { height: 48, borderRadius: 22 },
  // Level with the first line, with its touch area reaching the edge of the screen.
  edit: { width: 44, height: 44, marginTop: -8, marginRight: -12, padding: 13 },
  photos: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 5,
    marginTop: 12,
    borderRadius: 14,
    overflow: "hidden",
  },
  // Up to three in a row, sharing the width.
  photo: { flexGrow: 1, flexBasis: "30%", height: 104, borderRadius: 4 },
});
