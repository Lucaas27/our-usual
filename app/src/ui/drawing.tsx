import { type StyleProp, View, type ViewStyle } from "react-native";
import { SvgXml } from "react-native-svg";
import type { Place } from "../places";

export function Drawing({ place, style }: { place: Place; style: StyleProp<ViewStyle> }) {
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={place.drawingLabel}
      style={[{ overflow: "hidden" }, style]}
    >
      <SvgXml xml={place.drawing} width="100%" height="100%" preserveAspectRatio="xMidYMid slice" />
    </View>
  );
}
