import { Pressable, StyleSheet, View } from "react-native";
import { type Kind, kinds } from "../places";
import { useTheme } from "../theme";
import { Drawing } from "./drawing";
import { Sheet } from "./sheet";
import { Text } from "./text";

/** Picks the kind of place by its drawing. */
export function KindSheet({
  kind,
  onKind,
  onClose,
}: {
  kind: Kind;
  onKind: (kind: Kind) => void;
  onClose: () => void;
}) {
  const { colours } = useTheme();
  return (
    <Sheet title="What kind of place?" onClose={onClose}>
      <View style={styles.tiles}>
        {kinds.map((option) => {
          const selected = option === kind;
          return (
            <Pressable
              key={option}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => {
                onKind(option);
                onClose();
              }}
              style={({ pressed }) => [
                styles.tile,
                {
                  backgroundColor: colours.card,
                  borderColor: selected ? colours.accent : colours.card,
                  opacity: pressed ? 0.8 : 1,
                },
              ]}
            >
              <Drawing kind={option} style={{ height: 92 }} />
              <Text weight={600} size={16} style={{ paddingHorizontal: 14, paddingVertical: 10 }}>
                {option}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  tile: {
    flexBasis: "45%",
    flexGrow: 1,
    maxWidth: "48.2%",
    borderWidth: 3,
    borderRadius: 22,
    overflow: "hidden",
  },
});
