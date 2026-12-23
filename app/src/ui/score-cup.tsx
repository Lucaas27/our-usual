import Svg, { Circle, Rect, Text } from "react-native-svg";
import { useTheme } from "../theme";

/** The signature mark: a coffee cup from above, with the score where the coffee would be. */
export function ScoreCup({ score, size = 44 }: { score: number; size?: number }) {
  const { colours } = useTheme();
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      accessible
      accessibilityRole="image"
      accessibilityLabel={`${score} out of 10`}
    >
      <Circle cx={24} cy={24} r={23.5} fill={colours.saucer} />
      <Rect x={34} y={19.5} width={13} height={9} rx={4.5} fill={colours.accent} />
      <Circle cx={24} cy={24} r={17} fill={colours.accent} />
      <Text
        x={24}
        y={30}
        textAnchor="middle"
        fontFamily="Onest_700Bold"
        fontSize={17}
        fill={colours.onAccent}
      >
        {score}
      </Text>
    </Svg>
  );
}
