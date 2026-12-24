import type { LucideIcon } from "lucide-react-native";
import { Pressable, type StyleProp, type ViewStyle } from "react-native";
import { useTheme } from "../theme";
import { Text } from "./text";

type Tone = "accent" | "ink" | "card" | "float" | "highlight" | "danger";

type ButtonProps = {
  label: string;
  onPress?: () => void;
  icon?: LucideIcon;
  tone?: Tone;
  height?: number;
  disabled?: boolean;
  selected?: boolean;
  /** For when the label only makes sense beside what is around it. */
  accessibilityLabel?: string;
  /** How far the label may grow with the phone's text size, for buttons that share a tight row. */
  maxFontSizeMultiplier?: number;
  style?: StyleProp<ViewStyle>;
};

function useTone(tone: Tone) {
  const { colours } = useTheme();
  return {
    accent: [colours.accent, colours.onAccent],
    ink: [colours.ink, colours.background],
    card: [colours.card, colours.ink],
    float: [colours.float, colours.ink],
    highlight: [colours.highlight, colours.onHighlight],
    danger: [colours.danger, colours.background],
  }[tone] as [background: string, text: string];
}

export function Button({
  label,
  onPress,
  icon: Icon,
  tone = "accent",
  height = 56,
  disabled = false,
  selected,
  accessibilityLabel,
  maxFontSizeMultiplier,
  style,
}: ButtonProps) {
  const [background, text] = useTone(tone);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        {
          minHeight: height,
          paddingHorizontal: 18,
          borderRadius: height / 2,
          backgroundColor: background,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 7,
          opacity: disabled ? 0.5 : pressed ? 0.8 : 1,
        },
        style,
      ]}
    >
      {Icon ? <Icon size={21} color={text} strokeWidth={2.5} /> : null}
      <Text
        weight={600}
        size={17}
        colour={text}
        {...(maxFontSizeMultiplier ? { maxFontSizeMultiplier } : undefined)}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function RoundButton({
  label,
  icon: Icon,
  onPress,
  tone = "card",
  disabled = false,
}: {
  label: string;
  icon: LucideIcon;
  onPress: () => void;
  tone?: Tone;
  disabled?: boolean;
}) {
  const [background, text] = useTone(tone);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 44,
        height: 44,
        borderRadius: 22,
        backgroundColor: background,
        alignItems: "center",
        justifyContent: "center",
        opacity: disabled ? 0.5 : pressed ? 0.8 : 1,
      })}
    >
      <Icon size={22} color={text} />
    </Pressable>
  );
}
