import { type StyleProp, View, type ViewStyle } from "react-native";
import { SvgXml } from "react-native-svg";
import { drawings } from "../drawings";
import { type Kind, kinds } from "../places";

/** The whole drawing in one still picture, for lists. Steam is left out, because it only looks right moving. */
const still = Object.fromEntries(
  kinds.map((kind) => {
    const parts = drawings[kind].parts.filter(({ move }) => move !== "steam");
    const drawn = parts.map(({ svg, move }) =>
      move === "glow" ? `<g opacity="0.25">${svg}</g>` : svg,
    );
    return [
      kind,
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 200">${drawn.join("")}</svg>`,
    ];
  }),
) as Record<Kind, string>;

/** Stands in for a photo. Hidden from screen readers, because the kind is always written beside it. */
export function Drawing({ kind, style }: { kind: Kind; style: StyleProp<ViewStyle> }) {
  return (
    <View
      testID={`still drawing of ${kind}`}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[{ overflow: "hidden", backgroundColor: drawings[kind].ground }, style]}
    >
      <SvgXml xml={still[kind]} width="100%" height="100%" preserveAspectRatio="xMidYMid slice" />
    </View>
  );
}
