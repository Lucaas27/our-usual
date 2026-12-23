import { useRouter } from "expo-router";
import { Pencil } from "lucide-react-native";
import { Pressable, StyleSheet, View } from "react-native";
import { dayName, gapName, type Place, toDate, today, toPounds, type Visit } from "../places";
import { useTheme } from "../theme";
import { Photo } from "./photo";
import { ScoreCup } from "./score-cup";
import { Text } from "./text";

/** "Sam", "Sam and Priya", or "Sam, Priya and Mum". */
const listed = (names: string[]) =>
  names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

/** Every visit to a place, newest first, on a line with the time between them. */
export function VisitTimeline({ place }: { place: Place }) {
  return place.visits.map((visit, index) => (
    <TimelineVisit key={visit.id} visit={visit} before={place.visits[index + 1]} />
  ));
}

function TimelineVisit({ visit, before }: { visit: Visit; before?: Visit }) {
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
  const isBare =
    visit.dishes.length === 0 && !about && !visit.note && visit.wouldGoBack === undefined;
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
              <Text weight={600} size={17}>
                {visit.dishes.join(", ")}
              </Text>
            ) : null}
            {about ? (
              <Text size={15} colour={colours.muted}>
                {about}
              </Text>
            ) : null}
            {visit.wouldGoBack === undefined ? null : (
              <Text size={15} colour={colours.muted}>
                {visit.wouldGoBack ? "Would go back" : "Wouldn’t go back"}
              </Text>
            )}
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

const styles = StyleSheet.create({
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
