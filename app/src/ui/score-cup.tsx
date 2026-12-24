import Svg, { Circle, Rect, Text } from "react-native-svg";
import { useTheme } from "../theme";

/** The signature mark: a coffee cup from above, with the score where the coffee would be. */
export function ScoreCup({
  score,
  size = 44,
  quiet = false,
  tone = "accent",
  label = `${score} out of 10`,
}: {
  score: number;
  size?: number;
  /** For map pins, so that only the chosen one is in colour. */
  quiet?: boolean;
  /** Blue for you, and amber for the others in a list. */
  tone?: "accent" | "highlight";
  /** For screen readers, when they need to hear whose score it is. */
  label?: string;
}) {
  const { colours } = useTheme();
  const isLong = String(score).length > 2;
  const cup = quiet ? colours.float : colours[tone];
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
    >
      <Circle cx={24} cy={24} r={23.5} fill={quiet ? colours.pinSaucer : colours.saucer} />
      <Rect x={34} y={19.5} width={13} height={9} rx={4.5} fill={cup} />
      <Circle cx={24} cy={24} r={17} fill={cup} />
      <Text
        x={24}
        y={isLong ? 29 : 30}
        textAnchor="middle"
        fontFamily="Onest_700Bold"
        fontSize={isLong ? 14.5 : 17}
        fill={quiet ? colours.ink : tone === "accent" ? colours.onAccent : colours.onHighlight}
      >
        {score}
      </Text>
    </Svg>
  );
}
