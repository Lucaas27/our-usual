import {
  Camera,
  type CameraRef,
  type InitialViewState,
  Map,
  UserLocation,
} from "@maplibre/maplibre-react-native";
import { LocateFixed } from "lucide-react-native";
import { type ComponentProps, type ReactNode, type RefObject, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useLocationAllowed, whereYouAre } from "../search-area";
import { floatShadow, useTheme } from "../theme";
import { Button, RoundButton } from "./button";
import { Text } from "./text";

type MoveHandler = NonNullable<ComponentProps<typeof Map>["onRegionDidChange"]>;

/** Every map in the app: the look, where you are if that's allowed, and what to do when it fails. */
export function BaseMap({
  start,
  camera,
  onMove,
  onSettle,
  onFailed,
  onRetry,
  children,
}: {
  start: InitialViewState;
  camera?: RefObject<CameraRef | null>;
  /** Many times a second while the map moves, and once more when it stops. */
  onMove?: MoveHandler;
  /** Only when it stops. */
  onSettle?: MoveHandler;
  onFailed?: (failed: boolean) => void;
  /** A new map is about to open at `start`. */
  onRetry?: () => void;
  children?: ReactNode;
}) {
  const [failed, setFailed] = useState(false);
  const report = (next: boolean) => {
    setFailed(next);
    onFailed?.(next);
  };
  const [attempt, setAttempt] = useState(0);
  const { colours, isDark } = useTheme();
  const showYou = useLocationAllowed();
  const ownCamera = useRef<CameraRef>(null);
  const view = camera ?? ownCamera;
  const you = useGoToYou(view);
  return (
    <View style={StyleSheet.absoluteFill}>
      <Map
        key={attempt}
        style={StyleSheet.absoluteFill}
        mapStyle={`https://tiles.openfreemap.org/styles/${isDark ? "dark" : "positron"}`}
        logo={false}
        attribution={false}
        compass={false}
        touchPitch={false}
        onRegionIsChanging={(event) => {
          if (event.nativeEvent.userInteraction) you.cancel();
          onMove?.(event);
        }}
        onRegionDidChange={(event) => {
          onMove?.(event);
          onSettle?.(event);
        }}
        onDidFinishLoadingMap={() => report(false)}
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
function useGoToYou(camera: RefObject<CameraRef | null>) {
  const [state, setState] = useState<"idle" | "finding" | "failed">("idle");
  const latest = useRef(0);
  const go = async () => {
    const turn = ++latest.current;
    setState("finding");
    try {
      const { longitude, latitude, rough } = await whereYouAre();
      if (turn !== latest.current) return;
      camera.current?.easeTo({
        center: [longitude, latitude],
        zoom: rough ? 11 : 15,
        duration: 600,
      });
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

/** The credit the map must always show. It opens the credits page. */
export function MapCredit({ onPress, bottom }: { onPress: () => void; bottom: number }) {
  const { colours } = useTheme();
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel="Credits: OpenFreeMap, OpenMapTiles and OpenStreetMap"
      onPress={onPress}
      hitSlop={12}
      style={[styles.credit, { bottom, backgroundColor: colours.float }]}
    >
      <Text size={12} colour={colours.muted}>
        OpenFreeMap © OpenMapTiles, data from OpenStreetMap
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
  credit: {
    position: "absolute",
    left: 12,
    maxWidth: "92%",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
});
