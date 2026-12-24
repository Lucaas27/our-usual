import { Plus, X } from "lucide-react-native";
import { Pressable, StyleSheet } from "react-native";
import { useTheme } from "../theme";
import { Text } from "./text";

/** A dish to tap. One that was picked is in colour, and a tap takes it off again. */
export function DishChip({
  name,
  about,
  isPicked,
  disabled = false,
  onPress,
}: {
  name: string;
  /** How often you had it, or how many others did. */
  about?: string;
  isPicked: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const { colours } = useTheme();
  const Icon = isPicked ? X : Plus;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${isPicked ? "Remove" : "Add"} ${[name, about].filter(Boolean).join(", ")}`}
      accessibilityState={{ selected: isPicked, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.chip,
        { backgroundColor: isPicked ? colours.accent : colours.card, opacity: disabled ? 0.5 : 1 },
      ]}
    >
      {isPicked ? null : <Icon size={16} color={colours.muted} strokeWidth={2.5} />}
      <Text
        weight={isPicked ? 600 : 500}
        colour={isPicked ? colours.onAccent : colours.ink}
        style={{ flexShrink: 1 }}
      >
        {name}
      </Text>
      {about ? (
        <Text size={14} colour={isPicked ? colours.onAccent : colours.muted}>
          {about}
        </Text>
      ) : null}
      {isPicked ? <Icon size={15} color={colours.onAccent} strokeWidth={2.5} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 15,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
});
