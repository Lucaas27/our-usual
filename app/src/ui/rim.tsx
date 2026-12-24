import { useFocusEffect, useNavigation } from "expo-router";
import { type ReactNode, useCallback, useContext, useState } from "react";
import {
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from "react-native-svg";
import type { Kind } from "../places";
import { onPicture, useTheme } from "../theme";
import { KindPill } from "./kind-pill";
import { Text } from "./text";
import { UnderMenu } from "./under-menu";

/** The saucer's rim: an arc that meets both edges of the screen at `height` and dips between them. */
export function saucer(width: number, height: number) {
  const radius = width * 1.1;
  const dip = radius - Math.sqrt(radius ** 2 - (width / 2) ** 2);
  const bottom = height + dip;
  return {
    bottom,
    arc: `M0 ${height}A${radius} ${radius} 0 0 0 ${width} ${height}`,
    /** A line between two distances from the left that stays `gap` above the rim. */
    above: (from: number, to: number, gap: number) => {
      const inner = radius - gap;
      const y = (x: number) => bottom - radius + Math.sqrt(inner ** 2 - (x - width / 2) ** 2);
      return `M${from} ${y(from)}A${inner} ${inner} 0 0 0 ${to} ${y(to)}`;
    },
    /** A point `below` the rim, at this distance from the left. */
    under: (x: number, below: number) => {
      const from = radius + below;
      return bottom - radius + Math.sqrt(from ** 2 - (x - width / 2) ** 2);
    },
  };
}

type RimProps = {
  /** Where the rim meets the edges of the screen. */
  height: number;
  picture: ReactNode;
  /** Darkens a photo, so that the words on it can be read. */
  shaded?: boolean;
  colour?: string;
  /** On top of the picture, above the rim. */
  children?: ReactNode;
};

/** A picture that ends in a saucer's rim. */
export function Rim({
  height,
  picture,
  shaded = false,
  colour,
  children,
  width: ownWidth,
  background,
}: RimProps & {
  /** For one that isn't as wide as the screen. */
  width?: number;
  /** For one that isn't on the screen's own colour. */
  background?: string;
}) {
  const { colours } = useTheme();
  const screen = useWindowDimensions();
  const width = ownWidth ?? screen.width;
  const { arc, bottom } = saucer(width, height);
  return (
    <View style={{ height: bottom + 2 }}>
      <View style={{ position: "absolute", top: 0, left: 0, right: 0, height: bottom }}>
        {picture}
      </View>
      <Svg width={width} height={bottom + 2} style={{ position: "absolute" }} pointerEvents="none">
        <Defs>
          <LinearGradient id="shade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#0C0F18" stopOpacity={0.42} />
            <Stop offset="0.3" stopColor="#0C0F18" stopOpacity={0} />
            <Stop offset="0.4" stopColor="#0C0F18" stopOpacity={0} />
            <Stop offset="1" stopColor="#0C0F18" stopOpacity={0.86} />
          </LinearGradient>
        </Defs>
        {shaded ? <Rect width={width} height={bottom} fill="url(#shade)" /> : null}
        <Path d={`${arc}V${bottom + 2}H0Z`} fill={background ?? colours.background} />
        <Path d={arc} stroke={colour ?? colours.accent} strokeWidth={3} fill="none" />
      </Svg>
      <View style={{ height }} pointerEvents="box-none">
        {children}
      </View>
    </View>
  );
}

const seatSize = 104;

/** A rim with a cup, or something as round, resting on its lowest point. */
export function RimWithSeat({
  seat,
  left,
  right,
  seatWidth = seatSize,
  isSeatTapped = seatWidth > seatSize,
  ...rim
}: RimProps & {
  seat?: ReactNode;
  left?: ReactNode;
  right?: ReactNode;
  /** For more than one cup, which may also be tapped. */
  seatWidth?: number;
  isSeatTapped?: boolean;
}) {
  const { colours } = useTheme();
  return (
    <View>
      <Rim {...rim} />
      <View style={styles.sides}>
        <View style={{ flex: 1, alignItems: "flex-start" }}>{left}</View>
        <View style={{ width: seatWidth }} />
        <View style={{ flex: 1, alignItems: "flex-end" }}>{right}</View>
      </View>
      {seat ? (
        <View
          pointerEvents={isSeatTapped ? "box-none" : "none"}
          style={[
            styles.seat,
            { top: rim.height - 5, width: seatWidth, backgroundColor: colours.background },
          ]}
        >
          {seat}
        </View>
      ) : null}
    </View>
  );
}

/** Whether the picture at the top has scrolled out from under the clock. */
export function usePastPicture(height: number) {
  const [isPast, setIsPast] = useState(false);
  const onScroll = ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) =>
    setIsPast(nativeEvent.contentOffset.y > height - 20);
  /** For when the screen starts at the top again without a scroll. */
  const backToTop = () => setIsPast(false);
  return { isPast, onScroll, backToTop };
}

/** Keeps the clock and battery readable: white on a picture, and the theme's colour after it. */
export function StatusBarOverPicture({ isPast }: { isPast: boolean }) {
  const { isDark } = useTheme();
  const navigation = useNavigation();
  const isUnderMenu = useContext(UnderMenu);
  const statusBarStyle = isPast && !isDark ? "dark" : "light";
  useFocusEffect(
    useCallback(() => {
      // The pages under the menu share one screen, so the one you're on decides for it.
      (isUnderMenu ? navigation.getParent() : navigation)?.setOptions({ statusBarStyle });
    }, [navigation, isUnderMenu, statusBarStyle]),
  );
  return null;
}

/** A fact beside the cup. */
export function SideFact({
  label,
  value,
  end = false,
}: {
  label: string;
  value: string;
  end?: boolean;
}) {
  const { colours } = useTheme();
  const textAlign = end ? "right" : "left";
  return (
    <View accessible accessibilityLabel={`${label}, ${value}`} style={{ gap: 1 }}>
      <Text size={14} colour={colours.muted} style={{ textAlign }} maxFontSizeMultiplier={1.3}>
        {label}
      </Text>
      <Text weight={600} size={17} style={{ textAlign }} maxFontSizeMultiplier={1.3}>
        {value}
      </Text>
    </View>
  );
}

/** The name of a place, at the foot of its picture. */
export function PictureTitle({
  title,
  text,
  kind,
  onKind,
}: {
  title: string;
  text?: string;
  kind?: Kind;
  /** Makes the kind a button. */
  onKind?: () => void;
}) {
  return (
    <View pointerEvents="box-none" style={styles.title}>
      <View pointerEvents="none" style={styles.words}>
        <Text
          accessibilityRole="header"
          weight={600}
          size={36}
          colour={onPicture.ink}
          numberOfLines={3}
          style={{ lineHeight: 40 }}
        >
          {title}
        </Text>
        {text ? (
          <Text size={15} colour={onPicture.ink} numberOfLines={2}>
            {text}
          </Text>
        ) : null}
      </View>
      {kind ? (
        <View pointerEvents={onKind ? "box-none" : "none"} style={{ marginTop: 4 }}>
          <KindPill kind={kind} onPress={onKind} />
        </View>
      ) : null}
    </View>
  );
}

/** A round button that can be seen on any picture. */
export function PictureButton({
  label,
  onPress,
  children,
}: {
  label: string;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.round, { opacity: pressed ? 0.8 : 1 }]}
    >
      {children}
    </Pressable>
  );
}

/** Stands in for a photo until there is one: a saucer, seen from above. */
export function Saucers() {
  const { width } = useWindowDimensions();
  return (
    <View style={{ flex: 1, backgroundColor: onPicture.blue }}>
      <Svg width="100%" height="100%">
        {[1.02, 0.85, 0.66].map((size) => (
          <Circle
            key={size}
            cx={width / 2}
            cy={-width * 0.45}
            r={width * size}
            fill="none"
            stroke={onPicture.ink}
            strokeOpacity={0.2}
            strokeWidth={1.5}
          />
        ))}
      </Svg>
    </View>
  );
}

/** Lets a list fade out behind the buttons at the bottom of the screen. */
export function Fade() {
  const { colours } = useTheme();
  return (
    // The view fills the bar to its edges. On its own, the drawing would stop at the bar's padding.
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id="fade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={colours.background} stopOpacity={0} />
            <Stop offset="0.4" stopColor={colours.background} stopOpacity={1} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#fade)" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  // Starts level with the edges of the rim, where there is room either side of the cup.
  sides: { flexDirection: "row", marginTop: -10, paddingHorizontal: 20, minHeight: 72 },
  seat: {
    position: "absolute",
    alignSelf: "center",
    height: seatSize,
    borderRadius: seatSize / 2,
    alignItems: "center",
    justifyContent: "center",
  },
  words: { gap: 5 },
  title: { flex: 1, justifyContent: "flex-end", gap: 5, paddingHorizontal: 20, paddingBottom: 14 },
  round: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: onPicture.button,
  },
});
