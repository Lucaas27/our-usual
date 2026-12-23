import { Bookmark } from "lucide-react-native";
import { View } from "react-native";
import { useTheme } from "../theme";

/** Sits where the score would be. The design uses the same mark for these places on the map. */
export function WantMark({ size = 44 }: { size?: number }) {
  const { colours } = useTheme();
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel="Want to try"
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: colours.highlight,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Bookmark size={size * 0.45} color={colours.onHighlight} strokeWidth={2.5} />
    </View>
  );
}
