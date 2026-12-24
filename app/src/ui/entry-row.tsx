import { Link } from "expo-router";
import type { ReactNode } from "react";
import {
  Pressable,
  type StyleProp,
  StyleSheet,
  useWindowDimensions,
  View,
  type ViewStyle,
} from "react-native";
import { addressToTellApart, type Entry, toDate, today, visitLine } from "../places";
import { onPicture, useTheme } from "../theme";
import { Drawing } from "./drawing";
import { Photo } from "./photo";
import { Rim } from "./rim";
import { ScoreCup } from "./score-cup";
import { Text } from "./text";

/** Space at each side of a visit's card, and the same between two of them. */
const gap = 16;

/** One visit in the diary, on a card: a wide photo that ends in a saucer's rim, or a slim row. */
export function EntryRow({ entry }: { entry: Entry }) {
  const { colours } = useTheme();
  const { width } = useWindowDimensions();
  const { visitedOn, score, photos } = entry.visit;
  const card = [styles.card, { backgroundColor: colours.card }];
  const [photo] = photos;
  const date = toDate(visitedOn);
  if (!photo) {
    return (
      <EntryLink entry={entry} style={[card, styles.row, { padding: 18 }]}>
        <View style={{ width: 44 }}>
          <Text weight={600} size={26} maxFontSizeMultiplier={1.2} style={{ lineHeight: 32 }}>
            {date.getDate()}
          </Text>
          <Text size={14} colour={colours.muted} maxFontSizeMultiplier={1.2}>
            {weekday(visitedOn, "short")}
          </Text>
        </View>
        <Words entry={entry} withNote />
        <ScoreCup score={score} size={48} />
      </EntryLink>
    );
  }
  return (
    <EntryLink entry={entry} style={card}>
      <View>
        <Rim
          height={180}
          width={width - gap * 2}
          background={colours.card}
          shaded
          picture={<Photo name={photo} style={{ flex: 1 }} />}
        >
          <View style={{ flex: 1 }} />
          <View style={styles.date}>
            <Text
              weight={600}
              size={38}
              colour={onPicture.ink}
              maxFontSizeMultiplier={1.2}
              style={{ lineHeight: 46 }}
            >
              {date.getDate()}
            </Text>
            <Text weight={600} colour={onPicture.ink} maxFontSizeMultiplier={1.2}>
              {weekday(visitedOn, "long")}
            </Text>
          </View>
        </Rim>
        <View style={[styles.seat, { backgroundColor: colours.card }]}>
          <ScoreCup score={score} size={60} />
        </View>
      </View>
      <View style={{ paddingHorizontal: 18, paddingTop: 8, paddingBottom: 18 }}>
        <Words entry={entry} size={21} withNote />
      </View>
    </EntryLink>
  );
}

/** The visit's first photo, or a drawing until there is one. */
export function EntryPicture({ entry }: { entry: Entry }) {
  const [photo] = entry.visit.photos;
  return photo ? (
    <Photo name={photo} style={styles.picture} />
  ) : (
    <Drawing kind={entry.place.kind} style={styles.picture} />
  );
}

/** One visit where its day is already named above it. */
export function SmallEntryRow({ entry }: { entry: Entry }) {
  return (
    <EntryLink entry={entry} style={styles.row}>
      <EntryPicture entry={entry} />
      <Words entry={entry} />
      <ScoreCup score={entry.visit.score} size={48} />
    </EntryLink>
  );
}

const weekday = (day: string, length: "long" | "short") =>
  day === today() ? "Today" : toDate(day).toLocaleDateString("en-GB", { weekday: length });

/** All of a visit can be tapped, and opens its place. */
function EntryLink({
  entry,
  style,
  children,
}: {
  entry: Entry;
  style: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  return (
    <Link href={{ pathname: "/place/[id]", params: { id: entry.place.id } }} asChild>
      <Pressable accessibilityRole="button" style={StyleSheet.flatten(style)}>
        {children}
      </Pressable>
    </Link>
  );
}

function Words({
  entry: { place, visit },
  size = 18,
  withNote = false,
}: {
  entry: Entry;
  size?: number;
  withNote?: boolean;
}) {
  const { colours } = useTheme();
  const address = addressToTellApart(place);
  return (
    <View style={{ flex: 1, gap: 3 }}>
      <Text weight={600} size={size}>
        {place.name}
      </Text>
      {[visitLine(visit) || place.kind, address].filter(Boolean).map((line) => (
        <Text key={line} size={15} colour={colours.muted}>
          {line}
        </Text>
      ))}
      {withNote && visit.note ? <Text numberOfLines={4}>{visit.note}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: gap, marginBottom: gap, borderRadius: 24, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: 14 },
  picture: { width: 64, height: 64, borderRadius: 16 },
  date: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 8,
    paddingHorizontal: 20,
    paddingBottom: 4,
  },
  // Rests on the rim, clear of the words below.
  seat: {
    position: "absolute",
    right: 20,
    bottom: 2,
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: "center",
    justifyContent: "center",
  },
});
