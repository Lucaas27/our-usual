import {
  Beer,
  ChevronDown,
  Coffee,
  Croissant,
  type LucideIcon,
  ShoppingBag,
  Utensils,
} from "lucide-react-native";
import { Pressable, StyleSheet, View } from "react-native";
import type { Kind } from "../places";
import { onPicture } from "../theme";
import { Text } from "./text";

export const kindIcons: Record<Kind, LucideIcon> = {
  Coffee,
  Restaurant: Utensils,
  "Pub or bar": Beer,
  Bakery: Croissant,
  Takeaway: ShoppingBag,
};

/** The kind of place, on top of its picture. With `onPress` it can be changed. */
export function KindPill({ kind, onPress }: { kind: Kind; onPress?: () => void }) {
  const Icon = kindIcons[kind];
  const inside = (
    <>
      <Icon size={19} color={onPicture.blue} strokeWidth={2.2} />
      <Text weight={600} size={16} colour={onPicture.blue} maxFontSizeMultiplier={1.4}>
        {kind}
      </Text>
    </>
  );
  if (!onPress) return <View style={styles.pill}>{inside}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Kind of place, ${kind}`}
      accessibilityHint="Changes what kind of place this is"
      hitSlop={{ top: 4, bottom: 4 }}
      onPress={onPress}
      style={({ pressed }) => [styles.pill, { opacity: pressed ? 0.8 : 1 }]}
    >
      {inside}
      <ChevronDown size={17} color={onPicture.blue} strokeWidth={2.6} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    alignSelf: "flex-start",
    minHeight: 38,
    paddingLeft: 11,
    paddingRight: 13,
    borderRadius: 19,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    backgroundColor: onPicture.ink,
  },
});
