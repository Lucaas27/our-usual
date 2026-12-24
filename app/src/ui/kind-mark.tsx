import { View } from "react-native";
import type { Kind } from "../places";
import { useTheme } from "../theme";
import { kindIcons } from "./kind-pill";

/** Sits where the score would be, for a place that isn't on your lists. */
export function KindMark({ kind, size = 44 }: { kind: Kind; size?: number }) {
  const { colours } = useTheme();
  const Icon = kindIcons[kind];
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={kind}
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        borderWidth: 2,
        borderColor: colours.accent,
        backgroundColor: colours.card,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Icon size={size * 0.45} color={colours.accent} strokeWidth={2.2} />
    </View>
  );
}
