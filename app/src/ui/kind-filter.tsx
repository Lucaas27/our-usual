import { X } from "lucide-react-native";
import { useRef } from "react";
import { Pressable, ScrollView, type ScrollViewInstance, StyleSheet } from "react-native";
import { type Kind, kinds } from "../places";
import { useTheme } from "../theme";
import { Text } from "./text";

/** Shows one kind of place on the map, or all of them. It floats below the map's buttons. */
export function KindFilter({
  kind,
  onKind,
  top,
}: {
  kind?: Kind;
  onKind: (kind?: Kind) => void;
  top: number;
}) {
  const { colours } = useTheme();
  const row = useRef<ScrollViewInstance>(null);
  const starts = useRef(new Map<Kind | undefined, number>());
  const choose = (option?: Kind) => {
    onKind(option);
    // All of the chosen one shows, with the end of the one before it.
    const start = starts.current.get(option) ?? 0;
    row.current?.scrollTo({ x: Math.max(0, start - 60) });
  };
  return (
    <ScrollView
      ref={row}
      horizontal
      showsHorizontalScrollIndicator={false}
      style={[styles.row, { top: top - shadowRoom }]}
      contentContainerStyle={styles.kinds}
    >
      {[undefined, ...kinds].map((option) => {
        const isOn = option === kind;
        const colour = isOn ? colours.onAccent : colours.ink;
        return (
          <Pressable
            key={option ?? "all"}
            accessibilityRole="button"
            accessibilityState={{ selected: isOn }}
            accessibilityHint={isOn && option ? "Shows every kind again" : undefined}
            hitSlop={{ top: 2, bottom: 2 }}
            onLayout={({ nativeEvent }) => starts.current.set(option, nativeEvent.layout.x)}
            onPress={() => choose(isOn ? undefined : option)}
            style={[styles.kind, { backgroundColor: isOn ? colours.accent : colours.float }]}
          >
            <Text weight={600} colour={colour} maxFontSizeMultiplier={1.3}>
              {option ?? "All"}
            </Text>
            {isOn && option ? <X size={16} color={colour} strokeWidth={2.5} /> : null}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** The row would cut off the shadows without it. */
const shadowRoom = 14;

const styles = StyleSheet.create({
  row: { position: "absolute", left: 0, right: 0 },
  kinds: { gap: 8, paddingHorizontal: 16, paddingVertical: shadowRoom },
  kind: {
    height: 40,
    paddingHorizontal: 15,
    borderRadius: 20,
    boxShadow: "0 3px 12px rgba(8, 11, 20, 0.18)",
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
});
