import { TextInput, type TextInputProps, View } from "react-native";
import { useTheme } from "../theme";
import { Text } from "./text";

/** A text box with its label above it. */
export function Field({
  label,
  problem,
  style,
  ...input
}: TextInputProps & { label: string; problem?: string }) {
  const { colours, isDark } = useTheme();
  return (
    <View style={{ gap: 8 }}>
      <Text weight={600} size={17}>
        {label}
      </Text>
      <TextInput
        accessibilityLabel={label}
        accessibilityHint={problem}
        placeholderTextColor={colours.muted}
        selectionColor={colours.accent}
        keyboardAppearance={isDark ? "dark" : "light"}
        maxFontSizeMultiplier={1.6}
        {...input}
        style={[
          {
            minHeight: 52,
            paddingHorizontal: 18,
            paddingVertical: 14,
            borderRadius: 24,
            backgroundColor: colours.card,
            color: colours.ink,
            fontFamily: "Onest_400Regular",
            fontSize: 17,
          },
          style,
        ]}
      />
      {problem ? <Text size={15}>{problem}</Text> : null}
    </View>
  );
}
