import { Pressable, StyleSheet } from "react-native";
import { type Rating, ratings, ratingWords } from "../dish-ratings";
import { useTheme } from "../theme";
import { RatingMark } from "./rating-mark";
import { Sheet } from "./sheet";
import { Text } from "./text";

/** Asks how one dish was. Tapping outside changes nothing. */
export function RatingSheet({
  dish,
  rating,
  isNew = false,
  onRate,
  onClose,
}: {
  dish: string;
  rating?: Rating;
  /** It isn't on the visit yet, and an answer adds it. */
  isNew?: boolean;
  /** Without a rating, it is added without one, or loses the one it had. */
  onRate: (rating?: Rating) => void;
  onClose: () => void;
}) {
  const { colours } = useTheme();
  const without = isNew ? "Add without rating" : rating ? "Remove rating" : undefined;
  return (
    <Sheet title={dish} about="How was it?" onClose={onClose}>
      {ratings.map((one) => {
        const isPicked = one === rating;
        const colour = isPicked ? colours.onAccent : colours.ink;
        return (
          <Pressable
            key={one}
            accessibilityRole="button"
            accessibilityState={{ selected: isPicked }}
            onPress={() => onRate(one)}
            style={({ pressed }) => [
              styles.answer,
              {
                backgroundColor: isPicked ? colours.accent : colours.card,
                opacity: pressed ? 0.8 : 1,
              },
            ]}
          >
            <RatingMark rating={one} size={24} colour={colour} />
            <Text weight={600} size={17} colour={colour} style={{ flex: 1 }}>
              {ratingWords[one]}
            </Text>
          </Pressable>
        );
      })}
      {without ? (
        <Pressable accessibilityRole="button" onPress={() => onRate()} style={styles.without}>
          <Text weight={600} colour={colours.accent} style={{ textAlign: "center" }}>
            {without}
          </Text>
        </Pressable>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  answer: {
    minHeight: 56,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  without: { minHeight: 48, paddingVertical: 8, justifyContent: "center" },
});
