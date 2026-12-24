import { Search, X } from "lucide-react-native";
import type { ComponentProps } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { useTheme } from "../theme";
import { Text } from "./text";

/** A search box that looks as you type. */
export function SearchBox({
  label,
  placeholder,
  value,
  onChange,
  autoFocus = false,
}: {
  label: string;
  placeholder: string;
  value: string;
  onChange: (text: string) => void;
  autoFocus?: boolean;
}) {
  const { colours, isDark } = useTheme();
  return (
    <View style={[styles.box, { backgroundColor: colours.card }]}>
      <Search size={20} color={colours.muted} />
      <TextInput
        accessibilityLabel={label}
        placeholder={placeholder}
        placeholderTextColor={colours.muted}
        selectionColor={colours.accent}
        keyboardAppearance={isDark ? "dark" : "light"}
        maxFontSizeMultiplier={1.3}
        autoFocus={autoFocus}
        autoCorrect={false}
        returnKeyType="search"
        value={value}
        onChangeText={onChange}
        style={[styles.input, { color: colours.ink }]}
      />
      {value ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Clear"
          hitSlop={12}
          onPress={() => onChange("")}
        >
          <X size={20} color={colours.muted} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** The search box at the top of a screen of its own. */
export function SearchBar({
  onCancel,
  ...box
}: Omit<ComponentProps<typeof SearchBox>, "autoFocus"> & { onCancel: () => void }) {
  const { colours } = useTheme();
  return (
    <View style={styles.top}>
      <View style={{ flex: 1 }}>
        <SearchBox autoFocus {...box} />
      </View>
      <Pressable accessibilityRole="button" hitSlop={10} onPress={onCancel}>
        <Text weight={600} size={17} colour={colours.accent} maxFontSizeMultiplier={1.3}>
          Cancel
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  top: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  box: {
    minHeight: 48,
    borderRadius: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
  },
  input: { flex: 1, paddingVertical: 12, fontFamily: "Onest_400Regular", fontSize: 17 },
});
