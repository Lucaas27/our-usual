import { ChevronLeft, ChevronRight } from "lucide-react-native";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { dayName, toDate, today } from "../places";
import { useTheme } from "../theme";
import { Button, RoundButton } from "./button";
import { Sheet } from "./sheet";
import { Text } from "./text";

const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Pick the day of a visit. Days still to come can't be picked. */
export function DaySheet({
  day,
  onDay,
  onClose,
}: {
  day: string;
  onDay: (day: string) => void;
  onClose: () => void;
}) {
  const [month, setMonth] = useState(() => {
    const date = toDate(day);
    return new Date(date.getFullYear(), date.getMonth(), 1);
  });
  const { colours } = useTheme();
  const now = toDate(today());
  const year = month.getFullYear();
  const index = month.getMonth();
  const blanks = (month.getDay() + 6) % 7;
  const length = new Date(year, index + 1, 0).getDate();
  const isThisMonth = year === now.getFullYear() && index === now.getMonth();
  const pick = (next: string) => {
    onDay(next);
    onClose();
  };
  const yesterday = today(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  return (
    <Sheet title="When was it?" onClose={onClose}>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {[
          { label: "Today", value: today() },
          { label: "Yesterday", value: yesterday },
        ].map(({ label, value }) => (
          <Button
            key={label}
            label={label}
            tone={value === day ? "accent" : "card"}
            selected={value === day}
            height={48}
            onPress={() => pick(value)}
            style={{ flex: 1, borderRadius: 14 }}
          />
        ))}
      </View>
      <View style={styles.month}>
        <Text accessibilityLiveRegion="polite" weight={600} size={17} style={{ flex: 1 }}>
          {month.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}
        </Text>
        <RoundButton
          label="Previous month"
          icon={ChevronLeft}
          onPress={() => setMonth(new Date(year, index - 1, 1))}
        />
        <RoundButton
          label="Next month"
          icon={ChevronRight}
          disabled={isThisMonth}
          onPress={() => setMonth(new Date(year, index + 1, 1))}
        />
      </View>
      <View style={styles.days}>
        {weekdays.map((name) => (
          <View key={name} style={styles.weekday} accessibilityElementsHidden>
            <Text size={14} colour={colours.muted} maxFontSizeMultiplier={1.2}>
              {name}
            </Text>
          </View>
        ))}
        {Array.from({ length: blanks }, (_, blank) => (
          <View key={`blank ${blank}`} style={styles.day} />
        ))}
        {Array.from({ length }, (_, before) => {
          const value = today(new Date(year, index, before + 1));
          const selected = value === day;
          const disabled = value > today();
          return (
            <Pressable
              key={value}
              accessibilityRole="button"
              accessibilityLabel={dayName(value)}
              accessibilityState={{ selected, disabled }}
              disabled={disabled}
              onPress={() => pick(value)}
              style={styles.day}
            >
              <View
                style={[styles.mark, selected ? { backgroundColor: colours.accent } : undefined]}
              >
                <Text
                  weight={selected ? 700 : 500}
                  colour={selected ? colours.onAccent : disabled ? colours.muted : colours.ink}
                  style={{ opacity: disabled ? 0.45 : 1 }}
                  maxFontSizeMultiplier={1.2}
                >
                  {before + 1}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    </Sheet>
  );
}

// A seventh rounded up would push Sunday onto the next line.
const seventh = "14.28%";

const styles = StyleSheet.create({
  month: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 6 },
  days: { flexDirection: "row", flexWrap: "wrap" },
  weekday: { width: seventh, alignItems: "center", paddingVertical: 6 },
  day: { width: seventh, height: 46, alignItems: "center", justifyContent: "center" },
  mark: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
});
