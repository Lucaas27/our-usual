import { useRouter } from "expo-router";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { askDiary } from "../diary-ask";
import { countOf, listed, monthAndYear, toDate } from "../places";
import { busiestMonths, type MonthOut, type Taste } from "../taste";
import { onPicture, useTheme } from "../theme";
import { Drawing } from "./drawing";
import { kindColours } from "./kind-colours";
import { kindIcons } from "./kind-pill";
import { Photo } from "./photo";
import { Text } from "./text";

const nameOf = (month: string, length: "long" | "short") =>
  toDate(`${month}-01`).toLocaleDateString("en-GB", { month: length });

/** A picture for each month, and what kinds of place the visits were to. */
export function YearInMeals({ months, kinds }: Pick<Taste, "months" | "kinds">) {
  const { colours } = useTheme();
  const busiest = busiestMonths(months);
  return (
    <View style={{ gap: 14 }}>
      <View style={{ gap: 2 }}>
        <Text accessibilityRole="header" weight={600} size={20}>
          A year in meals
        </Text>
        {busiest.length > 0 ? (
          <Text size={15} colour={colours.muted}>
            You went out most in {listed(busiest.map((month) => nameOf(month, "long")))}.
          </Text>
        ) : null}
      </View>
      <View style={styles.months}>
        {months.map((month) => (
          <Month key={month.month} {...month} isBusiest={busiest.includes(month.month)} />
        ))}
      </View>
      <View style={{ gap: 12, marginTop: 6 }}>
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={styles.bar}
        >
          {kinds.map(({ kind, visits }) => (
            <View
              key={kind}
              style={{ flex: visits, borderRadius: 2, backgroundColor: kindColours[kind] }}
            />
          ))}
        </View>
        <View style={styles.key}>
          {kinds.map(({ kind, visits }) => {
            const Icon = kindIcons[kind];
            return (
              <View
                key={kind}
                accessible
                accessibilityLabel={`${kind}, ${countOf(visits, "visit")}`}
                style={styles.kind}
              >
                <View style={[styles.dot, { backgroundColor: kindColours[kind] }]}>
                  <Icon size={12} color={onPicture.ink} strokeWidth={2.4} />
                </View>
                <Text size={14} colour={colours.muted}>
                  {kind} {visits}
                </Text>
              </View>
            );
          })}
        </View>
      </View>
    </View>
  );
}

/** Opens that month in the diary's calendar. */
function Month({ month, visits, best, isBusiest }: MonthOut & { isBusiest: boolean }) {
  const { colours } = useTheme();
  const router = useRouter();
  // Three in a row, between the page's edges.
  const width = (useWindowDimensions().width - 40 - 2 * between) / 3;
  if (!best) {
    return (
      <View
        accessible
        accessibilityLabel={`${monthAndYear(month)}, no visits`}
        style={[styles.month, styles.words, { width, backgroundColor: colours.card }]}
      >
        <Text weight={600} size={17} colour={colours.muted} maxFontSizeMultiplier={1.3}>
          {nameOf(month, "short")}
        </Text>
      </View>
    );
  }
  const [photo] = best.visit.photos;
  const { kind } = best.place;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${monthAndYear(month)}, ${countOf(visits, "visit")}`}
      onPress={() => {
        askDiary({ month });
        router.navigate("/");
      }}
      style={({ pressed }) => [
        styles.month,
        { width, opacity: pressed ? 0.8 : 1 },
        isBusiest && { outlineWidth: 2.5, outlineOffset: 2, outlineColor: colours.accent },
      ]}
    >
      <View style={[StyleSheet.absoluteFill, styles.picture]}>
        {photo ? (
          <Photo name={photo} kind={kind} style={StyleSheet.absoluteFill} />
        ) : (
          <Drawing kind={kind} style={StyleSheet.absoluteFill} />
        )}
        <Svg width="100%" height="100%">
          <Defs>
            <LinearGradient id="month" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0.35" stopColor="#0C0F18" stopOpacity={0} />
              <Stop offset="1" stopColor="#0C0F18" stopOpacity={0.88} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#month)" />
        </Svg>
      </View>
      <View style={styles.words}>
        <Text weight={600} size={17} colour={onPicture.ink} maxFontSizeMultiplier={1.3}>
          {nameOf(month, "short")}
        </Text>
        <Text size={13} colour={onPicture.ink} maxFontSizeMultiplier={1.3}>
          {countOf(visits, "visit")}
        </Text>
      </View>
    </Pressable>
  );
}

const between = 8;

const styles = StyleSheet.create({
  months: { flexDirection: "row", flexWrap: "wrap", gap: between },
  month: { height: 124, borderRadius: 20, justifyContent: "flex-end" },
  picture: { borderRadius: 20, overflow: "hidden" },
  words: { paddingHorizontal: 12, paddingBottom: 9 },
  bar: { flexDirection: "row", gap: 2, height: 14, borderRadius: 7, overflow: "hidden" },
  key: { flexDirection: "row", flexWrap: "wrap", columnGap: 16, rowGap: 8 },
  kind: { flexDirection: "row", alignItems: "center", gap: 6 },
  dot: { width: 20, height: 20, borderRadius: 10, alignItems: "center", justifyContent: "center" },
});
