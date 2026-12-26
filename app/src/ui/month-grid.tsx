import { Fragment, type ReactNode, useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Animated,
  Platform,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import { monthName, today } from "../places";
import { useTheme } from "../theme";
import { mayMove } from "./motion";
import { Text } from "./text";

const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/**
 * A month, Monday first, with whatever `children` draws for each day. A swipe across it changes the
 * month, as the buttons above it do.
 */
export function MonthGrid({
  month,
  isLast,
  onMove,
  steadyRow,
  children,
}: {
  /** Any day in the month. */
  month: Date;
  /** There is no month after this one to go to. */
  isLast: boolean;
  /** Goes this many months on, or back when it is below zero. */
  onMove: (by: number) => void;
  /**
   * The height of a week, to keep room for six in every month. Without it, a calendar that sits at
   * the bottom of the screen moves its buttons from under the finger.
   */
  steadyRow?: number;
  children: (day: string, date: number) => ReactNode;
}) {
  const { colours } = useTheme();
  const year = month.getFullYear();
  const index = month.getMonth();
  const blanks = (new Date(year, index, 1).getDay() + 6) % 7;
  const length = new Date(year, index + 1, 0).getDate();
  const spare = 6 - Math.ceil((blanks + length) / 7);
  const name = monthName(today(new Date(year, index, 1)));
  const { width } = useWindowDimensions();
  const [shift] = useState(() => new Animated.Value(0));

  // An iPhone doesn't read out words that change by themselves, as Android does.
  const said = useRef(name);
  useEffect(() => {
    if (said.current === name) return;
    said.current = name;
    if (Platform.OS === "ios") AccessibilityInfo.announceForAccessibility(name);
  }, [name]);

  const settle = () =>
    Animated.timing(shift, { toValue: 0, duration: 200, useNativeDriver: true }).start();
  // 12 points across is a swipe, and 12 up or down first scrolls the screen instead.
  const swipe = usePanGesture({
    testID: "month-swipe",
    disableReanimated: true,
    activeOffsetX: [-12, 12],
    failOffsetY: [-12, 12],
    maxPointers: 1,
    onUpdate: ({ translationX }) => {
      // It gives a little at the last month, to show that there is no more.
      if (mayMove()) shift.setValue(isLast && translationX < 0 ? translationX / 4 : translationX);
    },
    onDeactivate: ({ canceled, translationX, velocityX }) => {
      const by = translationX < 0 ? 1 : -1;
      const isFar = Math.abs(translationX) > 60 || velocityX * -by > 500;
      if (!canceled && isFar && !(isLast && by > 0)) {
        onMove(by);
        // The new month comes in from the side that the finger pulled it from.
        if (mayMove()) shift.setValue(by * width);
      }
      if (mayMove()) settle();
      else shift.setValue(0);
    },
  });

  return (
    <GestureDetector gesture={swipe}>
      <Animated.View style={[styles.days, { transform: [{ translateX: shift }] }]}>
        {weekdays.map((weekday) => (
          <View key={weekday} style={styles.weekday} accessibilityElementsHidden>
            <Text size={14} colour={colours.muted} maxFontSizeMultiplier={1.2}>
              {weekday}
            </Text>
          </View>
        ))}
        {Array.from({ length: blanks }, (_, blank) => (
          <View key={`blank ${blank}`} style={{ width: seventh }} />
        ))}
        {Array.from({ length }, (_, before) => {
          const day = today(new Date(year, index, before + 1));
          return <Fragment key={day}>{children(day, before + 1)}</Fragment>;
        })}
        {steadyRow && spare > 0 ? (
          <View testID="spare-weeks" style={{ width: "100%", height: steadyRow * spare }} />
        ) : null}
      </Animated.View>
    </GestureDetector>
  );
}

/** The width of one day. A seventh rounded up would push Sunday onto the next line. */
export const seventh = "14.28%";

const styles = StyleSheet.create({
  days: { flexDirection: "row", flexWrap: "wrap" },
  weekday: { width: seventh, alignItems: "center", paddingVertical: 6 },
});
