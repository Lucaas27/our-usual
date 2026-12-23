import {
  Camera,
  type CameraRef,
  type InitialViewState,
  Map,
  UserLocation,
} from "@maplibre/maplibre-react-native";
import { type ComponentProps, type ReactNode, type Ref, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useLocationAllowed } from "../search-area";
import { useTheme } from "../theme";
import { Button } from "./button";
import { Text } from "./text";

type MoveHandler = NonNullable<ComponentProps<typeof Map>["onRegionDidChange"]>;

/** Every map in the app: the look, where you are if that's allowed, and what to do when it fails. */
export function BaseMap({
  start,
  camera,
  onMove,
  onSettle,
  onFailed,
  children,
}: {
  start: InitialViewState;
  camera?: Ref<CameraRef>;
  /** Many times a second while the map moves, and once more when it stops. */
  onMove?: MoveHandler;
  /** Only when it stops. */
  onSettle?: MoveHandler;
  onFailed?: (failed: boolean) => void;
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
        onRegionIsChanging={onMove}
        onRegionDidChange={(event) => {
          onMove?.(event);
          onSettle?.(event);
        }}
        onDidFinishLoadingMap={() => report(false)}
        onDidFailLoadingMap={() => report(true)}
      >
        <Camera ref={camera} initialViewState={start} />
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
              setAttempt(attempt + 1);
            }}
          />
        </View>
      ) : null}
    </View>
  );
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
  credit: {
    position: "absolute",
    left: 12,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
});
