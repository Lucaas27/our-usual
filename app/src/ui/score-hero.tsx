import { type ReactNode, useState } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { GestureDetector, type NativeGesture, usePanGesture } from "react-native-gesture-handler";
import { useTheme } from "../theme";
import { Rim, saucer } from "./rim";
import { ScoreCup } from "./score-cup";
import { Text } from "./text";

const cupSize = 70;
/** How far below the rim the numbers and the cup sit. */
const drop = 32;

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
  scroll,
}: {
  height: number;
  picture: ReactNode;
  /** Darkens a photo, so that the words on it can be read. */
  shaded: boolean;
  children: ReactNode;
  score: number | undefined;
  onScore: (score: number) => void;
  /** The form it scrolls with, which keeps still while a finger slides along the numbers. */
  scroll: NativeGesture;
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

  const nearest = (x: number) => values[Math.min(9, Math.max(0, Math.round((x - margin) / step)))]!;
  // The numbers follow a curve, so a slide along them also goes up and down. Whichever comes first
  // decides: 6 points across is a score, and 12 up or down scrolls the form.
  const slide = usePanGesture({
    testID: "score-slide",
    disableReanimated: true,
    activeOffsetX: [-6, 6],
    failOffsetY: [-12, 12],
    maxPointers: 1,
    block: scroll,
    onUpdate: ({ absoluteX }) => onScore(nearest(absoluteX)),
    onDeactivate: ({ absoluteX }) => choose(nearest(absoluteX)),
  });

  return (
    <View style={{ height: rim.bottom + 80 }}>
      <Rim height={height} picture={picture} shaded={shaded}>
        {children}
      </Rim>
      <GestureDetector gesture={slide}>
        <View style={{ position: "absolute", top: height, left: 0, right: 0, bottom: 0 }}>
          {/* Ten numbers can't each be as wide as a finger, so a tap beside them picks the nearest. */}
          <Pressable
            testID="score-row"
            accessible={false}
            onPress={({ nativeEvent }) => choose(nearest(nativeEvent.pageX))}
            style={StyleSheet.absoluteFill}
          />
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
      </GestureDetector>
    </View>
  );
}
