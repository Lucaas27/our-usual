import {
  Camera,
  type CameraRef,
  type InitialViewState,
  Map,
  UserLocation,
  useCurrentPosition,
} from "@maplibre/maplibre-react-native";
import { LocateFixed } from "lucide-react-native";
import {
  type ComponentProps,
  type ReactNode,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import Svg, { Defs, Path, Text as SvgText, TextPath } from "react-native-svg";
import { isRough, useLocationAllowed, whereYouAre } from "../search-area";
import type { Position } from "../squares";
import { floatShadow, useTheme } from "../theme";
import { Button, RoundButton } from "./button";
import { mapStyle, plainMapStyle } from "./map-style";
import { moveTime } from "./motion";
import { saucer } from "./rim";
import { Text } from "./text";

type MoveHandler = NonNullable<ComponentProps<typeof Map>["onRegionDidChange"]>;

/** Every map in the app: the look, where you are if that's allowed, and what to do when it fails. */
export function BaseMap({
  start,
  startAtYou = false,
  isStill = false,
  camera,
  onMove,
  onSettle,
  onFailed,
  onRetry,
  onYou,
  children,
}: {
  start: InitialViewState;
  /** Goes to where you are as it opens, if location is already allowed. */
  startAtYou?: boolean;
  /** A picture of a map: plain, without you on it, and a finger on it scrolls the page. */
  isStill?: boolean;
  camera?: RefObject<CameraRef | null>;
  /** Many times a second while the map moves, and once more when it stops. */
  onMove?: MoveHandler;
  /** Only when it stops. */
  onSettle?: MoveHandler;
  onFailed?: (failed: boolean) => void;
  /** A new map is about to open at `start`. */
  onRetry?: () => void;
  /** Someone asked to go to where they are, and the map is going, even if it is there already. */
  onYou?: () => void;
  children?: ReactNode;
}) {
  const [failed, setFailed] = useState(false);
  const report = (next: boolean) => {
    setFailed(next);
    onFailed?.(next);
  };
  const [attempt, setAttempt] = useState(0);
  const { colours, isDark } = useTheme();
  const isAllowed = useLocationAllowed();
  const showYou = isAllowed && !isStill;
  const ownCamera = useRef<CameraRef>(null);
  const view = camera ?? ownCamera;
  const you = useGoToYou(view, onYou);
  // Where the map's own dot is. It's known sooner than a position asked for with the button.
  const position = useCurrentPosition({ enabled: startAtYou && showYou });
  // Any earlier, the map's own opening view would undo the move.
  const [isLoaded, setIsLoaded] = useState(false);
  /** Also once someone has moved the map themselves. */
  const isStarted = useRef(false);
  useEffect(() => {
    if (!startAtYou || !isLoaded || !position || isStarted.current) return;
    isStarted.current = true;
    const { longitude, latitude, accuracy } = position.coords;
    view.current?.easeTo({ ...closeTo({ longitude, latitude }, isRough(accuracy)), duration: 0 });
  }, [startAtYou, isLoaded, position, view]);
  return (
    <View style={StyleSheet.absoluteFill}>
      <Map
        key={attempt}
        style={StyleSheet.absoluteFill}
        mapStyle={isStill ? plainMapStyle(isDark) : mapStyle(isDark)}
        logo={false}
        attribution={false}
        compass={false}
        touchPitch={false}
        dragPan={!isStill}
        touchZoom={!isStill}
        doubleTapZoom={!isStill}
        doubleTapHoldZoom={!isStill}
        touchRotate={!isStill}
        onRegionIsChanging={(event) => {
          if (event.nativeEvent.userInteraction) {
            isStarted.current = true;
            you.cancel();
          }
          onMove?.(event);
        }}
        onRegionDidChange={(event) => {
          onMove?.(event);
          onSettle?.(event);
        }}
        onDidFinishLoadingMap={() => {
          report(false);
          setIsLoaded(true);
        }}
        onDidFailLoadingMap={() => report(true)}
      >
        <Camera ref={view} initialViewState={start} />
        {showYou ? <UserLocation /> : null}
        {children}
      </Map>
      {failed ? (
        <View style={[styles.failed, { backgroundColor: colours.card }]}>
          <Text accessibilityRole="alert" weight={600} size={17} style={{ textAlign: "center" }}>
            The map couldn’t load
          </Text>
          <Text colour={colours.muted} style={{ textAlign: "center" }}>
            Check your signal, then try again.
          </Text>
          <Button
            label="Try again"
            tone="float"
            height={44}
            onPress={() => {
              report(false);
              onRetry?.();
              setAttempt(attempt + 1);
            }}
          />
        </View>
      ) : showYou ? (
        <View pointerEvents="box-none" style={styles.you}>
          {you.state === "failed" ? (
            <View style={[styles.lost, floatShadow, { backgroundColor: colours.float }]}>
              <Text accessibilityRole="alert" size={15}>
                Couldn’t find where you are
              </Text>
            </View>
          ) : null}
          <View style={[styles.round, floatShadow]}>
            <RoundButton
              label="Go to my location"
              icon={LocateFixed}
              tone="float"
              disabled={you.state === "finding"}
              onPress={you.go}
            />
          </View>
        </View>
      ) : null}
    </View>
  );
}

/** Moves the map to where you are, unless you move it yourself first. */
/** A rough position gets a wider view, because you could be anywhere in it. */
const closeTo = ({ longitude, latitude }: Position, rough: boolean) => ({
  center: [longitude, latitude] as [number, number],
  zoom: rough ? 11 : 15,
});

function useGoToYou(camera: RefObject<CameraRef | null>, onYou?: () => void) {
  const [state, setState] = useState<"idle" | "finding" | "failed">("idle");
  const latest = useRef(0);
  const go = async () => {
    const turn = ++latest.current;
    setState("finding");
    try {
      const { rough, ...position } = await whereYouAre();
      if (turn !== latest.current) return;
      camera.current?.easeTo({ ...closeTo(position, rough), duration: moveTime() });
      onYou?.();
      setState("idle");
    } catch {
      if (turn === latest.current) setState("failed");
    }
  };
  const cancel = () => {
    latest.current++;
    setState("idle");
  };
  return { state, go: () => void go(), cancel };
}

const creditLabel = "Credits: OpenMapTiles and OpenStreetMap";

/** The credit the map must always show, for a map that ends in a rim. It opens the credits page. */
export function RimCredit({ height, onPress }: { height: number; onPress: () => void }) {
  const { colours } = useTheme();
  const { width } = useWindowDimensions();
  const { bottom, above } = saucer(width, height);
  const middle = width / 2;
  // Either side of the cup.
  const sides = [
    { id: "credit-left", from: 8, to: middle - 54, words: "© OpenMapTiles", end: false },
    { id: "credit-right", from: middle + 54, to: width - 8, words: "© OpenStreetMap", end: true },
  ];
  const text = { fontFamily: "Onest_500Medium", fontSize: 10.5 };
  return (
    <>
      <Svg width={width} height={bottom} style={styles.curved} pointerEvents="none">
        <Defs>
          {sides.map(({ id, from, to }) => (
            <Path key={id} id={id} d={above(from, to, 7)} />
          ))}
        </Defs>
        {sides.flatMap(({ id, words, end }) =>
          // Once for the edge that keeps it readable on any part of the map, and once for the words.
          [colours.background, undefined].map((edge) => (
            <SvgText
              key={`${id}-${edge ?? "words"}`}
              {...text}
              fill={edge ?? colours.ink}
              stroke={edge}
              strokeWidth={edge ? 3 : 0}
              textAnchor={end ? "end" : "start"}
            >
              <TextPath href={`#${id}`} startOffset={end ? "100%" : "0%"}>
                {words}
              </TextPath>
            </SvgText>
          )),
        )}
      </Svg>
      {sides.map(({ id, end }) => (
        <Pressable
          key={id}
          // One is enough for a screen reader.
          accessible={!end}
          accessibilityRole="link"
          accessibilityLabel={creditLabel}
          onPress={onPress}
          style={[styles.side, end ? { right: 0 } : { left: 0 }, { top: height - 22 }]}
        />
      ))}
    </>
  );
}

/** The same credit, for any other map. */
export function MapCredit({ onPress, bottom }: { onPress: () => void; bottom: number }) {
  const { colours } = useTheme();
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={creditLabel}
      onPress={onPress}
      hitSlop={12}
      style={[styles.credit, { bottom, backgroundColor: colours.float }]}
    >
      <Text size={11} maxFontSizeMultiplier={1.3} colour={colours.muted}>
        © OpenMapTiles © OpenStreetMap
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  failed: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    padding: 32,
    gap: 12,
  },
  // Above the credit, and above the rim that covers the foot of the map screen.
  you: {
    position: "absolute",
    right: 16,
    bottom: 72,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  round: { borderRadius: 22 },
  lost: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 20 },
  curved: { position: "absolute", top: 0, left: 0 },
  side: { position: "absolute", width: 120, height: 44 },
  credit: {
    position: "absolute",
    left: 12,
    maxWidth: "92%",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
});
