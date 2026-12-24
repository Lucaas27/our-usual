import { Search, X } from "lucide-react-native";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { useTheme } from "../theme";
import { Text } from "./text";

/** The box at the top of a screen that searches as you type. */
export function SearchBar({
  label,
  placeholder,
  value,
  onChange,
  onCancel,
}: {
  label: string;
  placeholder: string;
  value: string;
  onChange: (text: string) => void;
  onCancel: () => void;
}) {
  const { colours, isDark } = useTheme();
  return (
    <View style={styles.top}>
      <View style={[styles.box, { backgroundColor: colours.card }]}>
        <Search size={20} color={colours.muted} />
        <TextInput
          accessibilityLabel={label}
          placeholder={placeholder}
          placeholderTextColor={colours.muted}
          selectionColor={colours.accent}
          keyboardAppearance={isDark ? "dark" : "light"}
          maxFontSizeMultiplier={1.3}
          autoFocus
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
    flex: 1,
    minHeight: 48,
    borderRadius: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
  },
  input: { flex: 1, paddingVertical: 12, fontFamily: "Onest_400Regular", fontSize: 17 },
});
