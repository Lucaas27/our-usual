import { useRouter } from "expo-router";
import { MapPin, X } from "lucide-react-native";
import { type ReactNode, useState } from "react";
import { Platform, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../theme";
import { Button, RoundButton } from "../ui/button";
import { Text } from "../ui/text";

const scoreRows = [
  [1, 2, 3, 4, 5],
  [6, 7, 8, 9, 10],
];

export default function LogVisitScreen() {
  const [score, setScore] = useState<number>();
  const [goBack, setGoBack] = useState<boolean>();
  const { colours } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  // On iPhone the screen is a card that already starts below the status bar.
  const top = Platform.OS === "ios" ? 20 : insets.top + 12;
  return (
    <View style={{ flex: 1, backgroundColor: colours.background }}>
      <ScrollView contentContainerStyle={{ paddingTop: top, padding: 20, gap: 24 }}>
        <View style={styles.header}>
          <Text accessibilityRole="header" weight={700} size={28}>
            Log a visit
          </Text>
          <RoundButton label="Close" icon={X} onPress={() => router.back()} />
        </View>
        <View style={[styles.place, { backgroundColor: colours.card }]}>
          <MapPin size={24} color={colours.accent} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text weight={600} size={18}>
              Choose a place
            </Text>
            <Text size={15} colour={colours.muted}>
              Coming in the next step
            </Text>
          </View>
        </View>
        <Section title="How was it?">
          <View style={{ gap: 8 }}>
            {scoreRows.map((row) => (
              <View key={row[0]} style={styles.row}>
                {row.map((value) => (
                  <Button
                    key={value}
                    label={String(value)}
                    height={52}
                    tone={score === value ? "accent" : "card"}
                    selected={score === value}
                    onPress={() => setScore(value)}
                    style={styles.option}
                  />
                ))}
              </View>
            ))}
          </View>
        </Section>
        <Section title="Would you go back?">
          <View style={styles.row}>
            {[true, false].map((value) => (
              <Button
                key={String(value)}
                label={value ? "Yes" : "No"}
                height={52}
                tone={goBack === value ? "accent" : "card"}
                selected={goBack === value}
                onPress={() => setGoBack(value)}
                style={styles.option}
              />
            ))}
          </View>
        </Section>
      </ScrollView>
      <View style={{ paddingHorizontal: 20, paddingTop: 14, paddingBottom: insets.bottom + 8 }}>
        <Button label="Saving isn’t ready yet" tone="ink" disabled />
      </View>
    </View>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: 10 }}>
      <Text accessibilityRole="header" weight={600} size={17}>
        {title}
      </Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  place: {
    minHeight: 72,
    paddingVertical: 12,
    paddingHorizontal: 18,
    borderRadius: 24,
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  row: { flexDirection: "row", gap: 8 },
  option: { flex: 1, paddingHorizontal: 4 },
});
