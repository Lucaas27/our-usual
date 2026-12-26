import { Plus, X } from "lucide-react-native";
import { Pressable, StyleSheet, View } from "react-native";
import { type Rating, ratingWords } from "../dish-ratings";
import { useTheme } from "../theme";
import { RatingMark } from "./rating-mark";
import { Text } from "./text";

/** A dish to tap. One that was picked on a menu is in colour, and a tap takes it off again. */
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

/** A dish on the visit. Its name asks how it was, and the cross takes it off. */
export function AddedDish({
  name,
  about,
  rating,
  onRate,
  onRemove,
}: {
  name: string;
  about?: string;
  rating?: Rating;
  onRate: () => void;
  onRemove: () => void;
}) {
  const { colours } = useTheme();
  const colour = colours.onAccent;
  return (
    <View style={[styles.added, { backgroundColor: colours.accent }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[name, about, rating ? ratingWords[rating] : "not rated"]
          .filter(Boolean)
          .join(", ")}
        accessibilityHint={rating ? "Changes your rating" : "Rates this dish"}
        onPress={onRate}
        style={styles.name}
      >
        {rating ? <RatingMark rating={rating} size={17} colour={colour} /> : null}
        <Text weight={600} colour={colour} style={{ flexShrink: 1 }}>
          {name}
        </Text>
        {about ? (
          <Text size={14} colour={colour}>
            {about}
          </Text>
        ) : null}
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Remove ${name}`}
        hitSlop={{ right: 4 }}
        onPress={onRemove}
        style={styles.remove}
      >
        <X size={15} color={colour} strokeWidth={2.5} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  added: { maxWidth: "100%", borderRadius: 15, flexDirection: "row" },
  name: {
    minHeight: 44,
    flexShrink: 1,
    paddingLeft: 14,
    paddingVertical: 9,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  remove: { width: 40, alignItems: "center", justifyContent: "center" },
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
