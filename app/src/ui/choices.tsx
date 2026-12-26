import type { ReactNode } from "react";
import { Pressable, ScrollView, type StyleProp, StyleSheet, type ViewStyle } from "react-native";
import { useTheme } from "../theme";
import { Text } from "./text";

/** A row of buttons of which one is always chosen, such as who or what a page shows. */
export function Choices<Key extends string>({
  choices,
  chosen,
  onChoose,
  style,
}: {
  choices: { key: Key; label: string; count?: number; picture?: ReactNode }[];
  chosen: Key;
  onChoose: (key: Key) => void;
  style?: StyleProp<ViewStyle>;
}) {
  const { colours } = useTheme();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={[{ flexGrow: 0 }, style]}
      contentContainerStyle={styles.row}
    >
      {choices.map(({ key, label, count, picture }) => {
        const isOn = key === chosen;
        const colour = isOn ? colours.onAccent : colours.ink;
        return (
          <Pressable
            key={key}
            accessibilityRole="button"
            accessibilityLabel={count === undefined ? label : `${label}, ${count}`}
            accessibilityState={{ selected: isOn }}
            onPress={() => onChoose(key)}
            style={[styles.choice, { backgroundColor: isOn ? colours.accent : colours.card }]}
          >
            {picture}
            <Text weight={600} colour={colour} maxFontSizeMultiplier={1.6}>
              {label}
            </Text>
            {count === undefined ? null : (
              <Text colour={colour} maxFontSizeMultiplier={1.6}>
                {count}
              </Text>
            )}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { gap: 8, paddingHorizontal: 20 },
  choice: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 22,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
});
