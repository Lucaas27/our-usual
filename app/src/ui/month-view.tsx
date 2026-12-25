import { ChevronLeft, ChevronRight } from "lucide-react-native";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { countOf, dayName, type Entry, monthName, toDate, today, useEntries } from "../places";
import { onPicture, useTheme } from "../theme";
import { Button, RoundButton } from "./button";
import { SmallEntryRow } from "./entry-row";
import { MonthGrid, seventh } from "./month-grid";
import { Photo } from "./photo";
import { StatusBarOverPicture } from "./rim";
import { Text } from "./text";

/** The first seven characters of a day, "2026-12", name its month. */
const monthOf = (day: string) => day.slice(0, 7);

/** A calendar with your photos on the days you went out. */
export function MonthView() {
  const [month, setMonth] = useState(() => monthOf(today()));
  const [tapped, setTapped] = useState<string>();
  const { colours } = useTheme();
  const insets = useSafeAreaInsets();
  const entries = useEntries();
  const inMonth = entries.filter(({ visit }) => monthOf(visit.visitedOn) === month);
  // The latest day out, until you tap another.
  const chosen =
    inMonth.find(({ visit }) => visit.visitedOn === tapped)?.visit.visitedOn ??
    inMonth[0]?.visit.visitedOn;
  const onDay = (day: string) => inMonth.filter(({ visit }) => visit.visitedOn === day);
  const first = toDate(`${month}-01`);
  const move = (by: number) =>
    setMonth(monthOf(today(new Date(first.getFullYear(), first.getMonth() + by, 1))));
  const thisMonth = monthOf(today());
  const oldest = monthOf(entries.at(-1)?.visit.visitedOn ?? today());
  return (
    <>
      <StatusBarOverPicture isPast />
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={{
          // Below the switch between list, month and map.
          paddingTop: insets.top + 66,
          paddingHorizontal: 20,
          paddingBottom: 32,
        }}
      >
        <View style={styles.header}>
          <View accessibilityLiveRegion="polite" style={{ flex: 1 }}>
            <Text accessibilityRole="header" weight={600} size={24}>
              {monthName(`${month}-01`)}
            </Text>
            <Text size={15} colour={colours.muted}>
              {countOf(inMonth.length, "visit")}
            </Text>
          </View>
          {month === thisMonth ? null : (
            <Button
              label="Today"
              tone="card"
              height={44}
              maxFontSizeMultiplier={1.2}
              onPress={() => setMonth(thisMonth)}
              style={{ paddingHorizontal: 14 }}
            />
          )}
          <RoundButton
            label="Previous month"
            icon={ChevronLeft}
            disabled={month <= oldest}
            onPress={() => move(-1)}
          />
          <RoundButton
            label="Next month"
            icon={ChevronRight}
            disabled={month >= thisMonth}
            onPress={() => move(1)}
          />
        </View>
        <MonthGrid month={first}>
          {(day, date) => (
            <Day
              day={day}
              date={date}
              entries={onDay(day)}
              selected={day === chosen}
              onPress={() => setTapped(day)}
            />
          )}
        </MonthGrid>
        {chosen ? (
          <View style={{ marginTop: 24, gap: 14 }}>
            <Text accessibilityRole="header" weight={600} size={20}>
              {dayName(chosen)}
            </Text>
            {onDay(chosen).map((entry) => (
              <SmallEntryRow key={entry.visit.id} entry={entry} />
            ))}
          </View>
        ) : (
          <Text colour={colours.muted} style={{ marginTop: 24, textAlign: "center" }}>
            Nothing logged this month.
          </Text>
        )}
      </ScrollView>
    </>
  );
}

function Day({
  day,
  date,
  entries,
  selected,
  onPress,
}: {
  day: string;
  date: number;
  entries: Entry[];
  selected: boolean;
  onPress: () => void;
}) {
  const { colours } = useTheme();
  const count = entries.length;
  if (count === 0) {
    return (
      <View style={styles.day}>
        <Text
          colour={colours.muted}
          maxFontSizeMultiplier={1.2}
          style={{ opacity: day > today() ? 0.45 : 1 }}
        >
          {date}
        </Text>
      </View>
    );
  }
  const pictured = entries.find(({ visit }) => visit.photos.length > 0);
  const photo = pictured?.visit.photos[0];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${dayName(day)}, ${countOf(count, "visit")}`}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={styles.day}
    >
      <View style={[styles.ring, { borderColor: selected ? colours.accent : "transparent" }]}>
        <View style={[styles.mark, { backgroundColor: colours.accent }]}>
          {photo ? (
            <>
              <Photo name={photo} kind={pictured?.place.kind} style={StyleSheet.absoluteFill} />
              <View style={[StyleSheet.absoluteFill, styles.shade]} />
            </>
          ) : null}
          <Text
            weight={600}
            colour={photo ? onPicture.ink : colours.onAccent}
            maxFontSizeMultiplier={1.2}
          >
            {date}
          </Text>
        </View>
      </View>
      {count > 1 ? (
        <View
          style={[
            styles.count,
            { backgroundColor: colours.accent, borderColor: colours.background },
          ]}
        >
          <Text weight={600} size={13} colour={colours.onAccent} maxFontSizeMultiplier={1}>
            {count}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 24, marginBottom: 10 },
  day: { width: seventh, height: 62, alignItems: "center", justifyContent: "center" },
  ring: { width: "100%", height: 60, borderWidth: 2.5, borderRadius: 18, padding: 2 },
  mark: {
    flex: 1,
    borderRadius: 14,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  // Keeps the number readable on a bright photo.
  shade: { backgroundColor: "rgba(12, 15, 24, 0.38)" },
  count: {
    position: "absolute",
    right: -3,
    top: -4,
    minWidth: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2.5,
    alignItems: "center",
    justifyContent: "center",
  },
});
