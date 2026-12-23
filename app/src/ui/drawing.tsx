import { type StyleProp, View, type ViewStyle } from "react-native";
import { SvgXml } from "react-native-svg";
import { chips, coffee, pastry, pints, ramen } from "../drawings";
import type { Kind } from "../places";

const drawings: Record<Kind, string> = {
  Coffee: coffee,
  Restaurant: ramen,
  "Pub or bar": pints,
  Bakery: pastry,
  Takeaway: chips,
};

/** Stands in for a photo. Hidden from screen readers, because the kind is always written beside it. */
export function Drawing({ kind, style }: { kind: Kind; style: StyleProp<ViewStyle> }) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[{ overflow: "hidden" }, style]}
    >
      <SvgXml
        xml={drawings[kind]}
        width="100%"
        height="100%"
        preserveAspectRatio="xMidYMid slice"
      />
    </View>
  );
}
