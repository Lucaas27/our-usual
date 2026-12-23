import { type ReactNode, useRef, useState } from "react";
import { type GestureResponderEvent, Pressable, useWindowDimensions, View } from "react-native";
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from "react-native-svg";
import { useTheme } from "../theme";
import { ScoreCup } from "./score-cup";
import { Text } from "./text";

const cupSize = 70;
/** How far below the rim the numbers and the cup sit. */
const drop = 32;

/** The saucer's rim: an arc that meets both edges of the screen at `height` and dips between them. */
function saucer(width: number, height: number) {
  const radius = width * 1.1;
  const dip = radius - Math.sqrt(radius ** 2 - (width / 2) ** 2);
  const bottom = height + dip;
  return {
    bottom,
    arc: `M0 ${height}A${radius} ${radius} 0 0 0 ${width} ${height}`,
    /** A point `below` the rim, at this distance from the left. */
    under: (x: number, below: number) => {
      const from = radius + below;
      return bottom - radius + Math.sqrt(from ** 2 - (x - width / 2) ** 2);
    },
  };
}

const wholes = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const tenths = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

/** A picture that ends in a saucer's rim, with a cup that is tapped or slid along it to score. */
export function ScoreHero({
  height,
  picture,
  shaded,
  children,
  score,
  onScore,
}: {
  height: number;
  picture: ReactNode;
  /** Darkens a photo, so that the words on it can be read. */
  shaded: boolean;
  children: ReactNode;
  score: number | undefined;
  onScore: (score: number) => void;
}) {
  // A whole number comes first. Then the rim shows its tenths, for anyone who wants one.
  const [whole, setWhole] = useState(score === undefined || score === 10 ? undefined : ~~score);
  const { colours } = useTheme();
  const { width } = useWindowDimensions();
  const rim = saucer(width, height);

  const values = whole === undefined ? wholes : tenths.map((tenth) => whole + tenth / 10);
  const chosen = values.findIndex((value) => value === score);
  const margin = 40;
  const step = (width - margin * 2) / (values.length - 1);
  const choose = (value: number) => {
    onScore(value);
    if (whole === undefined && value < 10) setWhole(value);
  };

  const start = useRef({ x: 0, y: 0 });
  const nearest = ({ nativeEvent }: GestureResponderEvent) =>
    values[Math.min(9, Math.max(0, Math.round((nativeEvent.pageX - margin) / step)))]!;

  return (
    <View style={{ height: rim.bottom + 80 }}>
      <View style={{ position: "absolute", top: 0, left: 0, right: 0, height: rim.bottom }}>
        {picture}
      </View>
      <Svg
        width={width}
        height={rim.bottom + 2}
        style={{ position: "absolute" }}
        pointerEvents="none"
      >
        <Defs>
          <LinearGradient id="shade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#0C0F18" stopOpacity={0.42} />
            <Stop offset="0.3" stopColor="#0C0F18" stopOpacity={0} />
            <Stop offset="0.4" stopColor="#0C0F18" stopOpacity={0} />
            <Stop offset="1" stopColor="#0C0F18" stopOpacity={0.86} />
          </LinearGradient>
        </Defs>
        {shaded ? <Rect width={width} height={rim.bottom} fill="url(#shade)" /> : null}
        <Path d={`${rim.arc}V${rim.bottom + 2}H0Z`} fill={colours.background} />
        <Path d={rim.arc} stroke={colours.accent} strokeWidth={3} fill="none" />
      </Svg>
      <View style={{ height }} pointerEvents="box-none">
        {children}
      </View>
      <View
        style={{ position: "absolute", top: height, left: 0, right: 0, bottom: 0 }}
        pointerEvents="box-none"
        onStartShouldSetResponderCapture={({ nativeEvent }) => {
          start.current = { x: nativeEvent.pageX, y: nativeEvent.pageY };
          return false;
        }}
        // Only a clearly sideways move is a score. Anything else scrolls the form.
        onMoveShouldSetResponderCapture={({ nativeEvent }) => {
          const across = Math.abs(nativeEvent.pageX - start.current.x);
          return across > 8 && across > 2 * Math.abs(nativeEvent.pageY - start.current.y);
        }}
        onResponderTerminationRequest={() => false}
        onResponderMove={(event) => onScore(nearest(event))}
        onResponderRelease={(event) => choose(nearest(event))}
      >
        {values.map((value, index) => {
          if (index === chosen) return null;
          // Next to the cup, the others make room for it.
          const away = chosen < 0 ? 0 : index - chosen;
          const nudge = away === 0 ? 0 : (Math.sign(away) * 15) / Math.abs(away);
          const x = Math.min(width - 16, Math.max(16, margin + step * index + nudge));
          return (
            <Pressable
              key={value}
              accessibilityRole="button"
              accessibilityState={{ selected: false }}
              accessibilityLabel={String(value)}
              onPress={() => choose(value)}
              style={{
                position: "absolute",
                left: x - step / 2,
                top: rim.under(x, drop) - height - 28,
                width: step,
                height: 56,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text
                size={17}
                weight={index < chosen ? 600 : 500}
                colour={chosen < 0 || index < chosen ? colours.ink : colours.muted}
                maxFontSizeMultiplier={1.2}
              >
                {whole === undefined ? value : `.${index}`}
              </Text>
            </Pressable>
          );
        })}
        {score === undefined || chosen < 0 ? null : (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: true }}
            accessibilityLabel={String(score)}
            accessibilityHint={whole === undefined ? undefined : "Goes back to whole numbers"}
            onPress={() => setWhole(undefined)}
            style={{
              position: "absolute",
              left: margin + step * chosen - cupSize / 2 - 4,
              top: rim.under(margin + step * chosen, drop - 2) - height - cupSize / 2 - 4,
              padding: 4,
              borderRadius: cupSize,
              backgroundColor: colours.background,
            }}
          >
            <ScoreCup score={score} size={cupSize} />
          </Pressable>
        )}
      </View>
    </View>
  );
}
