import { Fragment, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { today } from "../places";
import { useTheme } from "../theme";
import { Text } from "./text";

const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** A month, Monday first, with whatever `children` draws for each day. */
export function MonthGrid({
  month,
  children,
}: {
  /** Any day in the month. */
  month: Date;
  children: (day: string, date: number) => ReactNode;
}) {
  const { colours } = useTheme();
  const year = month.getFullYear();
  const index = month.getMonth();
  const blanks = (new Date(year, index, 1).getDay() + 6) % 7;
  const length = new Date(year, index + 1, 0).getDate();
  return (
    <View style={styles.days}>
      {weekdays.map((name) => (
        <View key={name} style={styles.weekday} accessibilityElementsHidden>
          <Text size={14} colour={colours.muted} maxFontSizeMultiplier={1.2}>
            {name}
          </Text>
        </View>
      ))}
      {Array.from({ length: blanks }, (_, blank) => (
        <View key={`blank ${blank}`} style={{ width: seventh }} />
      ))}
      {Array.from({ length }, (_, before) => {
        const day = today(new Date(year, index, before + 1));
        return <Fragment key={day}>{children(day, before + 1)}</Fragment>;
      })}
    </View>
  );
}

/** The width of one day. A seventh rounded up would push Sunday onto the next line. */
export const seventh = "14.28%";

const styles = StyleSheet.create({
  days: { flexDirection: "row", flexWrap: "wrap" },
  weekday: { width: seventh, alignItems: "center", paddingVertical: 6 },
});
