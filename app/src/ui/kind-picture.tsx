import { useIsFocused } from "expo-router";
import { useEffect, useState } from "react";
import { AccessibilityInfo, Animated, Easing, StyleSheet, View } from "react-native";
import Svg, { Circle, Defs, LinearGradient, Rect, Stop, SvgXml } from "react-native-svg";
import { drawings, drawingSize, type Move, type Part } from "../drawings";
import type { Kind } from "../places";
import { onPicture } from "../theme";

/** The phone runs these by itself, and it can only follow straight lines, so curves become short ones. */
const steps = Array.from({ length: 25 }, (_, index) => index / 24);
const wave = (time: number) => Math.sin(Math.PI * time);
/** Up and back within part of the time, and still for the rest. */
const between = (time: number, from: number, to: number) =>
  time < from || time > to ? 0 : wave((time - from) / (to - from));

type Path = (time: number) => number;

/** Where each move is at a time from 0 to 1. `rest` is the time it stops at when nothing may move. */
const moves: Record<
  Move,
  {
    seconds: number;
    rest: number;
    opacity?: Path;
    x?: Path;
    y?: Path;
    turn?: Path;
    origin?: string;
  }
> = {
  steam: { seconds: 4.2, rest: 0.5, opacity: (t) => 0.8 * wave(t), y: (t) => 16 - 42 * t },
  sway: { seconds: 12, rest: 0, turn: (t) => 9 * wave(2 * t), origin: "50% 56%" },
  dip: {
    seconds: 3.4,
    rest: 0,
    x: (t) => 7 * between(t, 0.5, 1),
    y: (t) => -12 * between(t, 0.5, 1),
    turn: (t) => -5 * between(t, 0.5, 1),
    origin: "60% 50%",
  },
  hop: { seconds: 3, rest: 0, y: (t) => -13 * between(t, 0, 0.3) },
  fizz: { seconds: 3, rest: 0.4, opacity: (t) => 0.9 * wave(t), y: (t) => -78 * t },
  glow: { seconds: 7.2, rest: 0.25, opacity: (t) => 0.27 + 0.15 * wave(2 * t) },
};

/** Off until the phone has answered, so that nothing moves for someone who asked for stillness. */
function useMayMove() {
  const [mayMove, setMayMove] = useState(false);
  useEffect(() => {
    let isHere = true;
    const listener = AccessibilityInfo.addEventListener("reduceMotionChanged", (reduced) =>
      setMayMove(!reduced),
    );
    AccessibilityInfo.isReduceMotionEnabled()
      .then((reduced) => isHere && setMayMove(!reduced))
      .catch(() => undefined);
    return () => {
      isHere = false;
      listener.remove();
    };
  }, []);
  return mayMove;
}

function MovingPart({
  part: { svg, move, after = 0 },
  scale,
  isMoving,
}: {
  part: Part;
  scale: number;
  isMoving: boolean;
}) {
  const does = move && moves[move];
  const [time] = useState(() => new Animated.Value(does?.rest ?? 0));
  const seconds = does?.seconds;
  const rest = does?.rest;
  useEffect(() => {
    if (!seconds || !isMoving) return;
    time.setValue(0);
    const run = Animated.sequence([
      Animated.delay(after * 1000),
      Animated.loop(
        Animated.timing(time, {
          toValue: 1,
          duration: seconds * 1000,
          easing: Easing.linear,
          useNativeDriver: true,
          // Otherwise anything waiting for the screen to settle would wait for ever.
          isInteraction: false,
        }),
      ),
    ]);
    run.start();
    return () => {
      run.stop();
      time.setValue(rest ?? 0);
    };
  }, [time, seconds, rest, after, isMoving]);

  const follow = (path: Path = () => 0) =>
    time.interpolate({ inputRange: steps, outputRange: steps.map(path) });
  const drawn = (
    <SvgXml
      xml={`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${drawingSize.width} ${drawingSize.height}">${svg}</svg>`}
      width="100%"
      height="100%"
    />
  );
  if (!does) return <View style={StyleSheet.absoluteFill}>{drawn}</View>;
  return (
    <Animated.View
      style={[
        StyleSheet.absoluteFill,
        {
          transformOrigin: does.origin,
          opacity: does.opacity ? follow(does.opacity) : 1,
          transform: [
            { translateX: follow(does.x && ((t) => does.x!(t) * scale)) },
            { translateY: follow(does.y && ((t) => does.y!(t) * scale)) },
            {
              rotate: time.interpolate({
                inputRange: steps,
                outputRange: steps.map((t) => `${does.turn?.(t) ?? 0}deg`),
              }),
            },
          ],
        },
      ]}
    >
      {drawn}
    </Animated.View>
  );
}

/**
 * Stands in for a photo at the top of a screen: the drawing for this kind of place, gently moving,
 * towards the right so that the words at the foot have room. Still while another screen is on top.
 */
export function KindPicture({ kind, top, scale }: { kind: Kind; top: number; scale: number }) {
  const mayMove = useMayMove();
  const isFocused = useIsFocused();
  const { ground, parts } = drawings[kind];
  const width = drawingSize.width * scale;
  const height = drawingSize.height * scale;
  const rings = [112, 142, 176].map((radius) => radius * scale);
  const reach = rings[2]! + 2;
  return (
    <View
      testID={`drawing of ${kind}`}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={{ flex: 1, overflow: "hidden", backgroundColor: ground }}
    >
      <View style={{ position: "absolute", top, right: -28, width, height }}>
        <Svg
          width={reach * 2}
          height={reach * 2}
          style={{ position: "absolute", left: width / 2 - reach, top: 104 * scale - reach }}
        >
          {rings.map((radius) => (
            <Circle
              key={radius}
              cx={reach}
              cy={reach}
              r={radius}
              fill="none"
              stroke={onPicture.ink}
              strokeOpacity={0.18}
              strokeWidth={1.5}
            />
          ))}
        </Svg>
        {parts.map((part, index) => (
          <MovingPart
            // The parts of one drawing never change places.
            key={`${kind} ${index}`}
            part={part}
            scale={scale}
            isMoving={mayMove && isFocused}
          />
        ))}
      </View>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id="foot" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0.38" stopColor="#0C0F18" stopOpacity={0} />
            <Stop offset="1" stopColor="#0C0F18" stopOpacity={0.72} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#foot)" />
      </Svg>
    </View>
  );
}
