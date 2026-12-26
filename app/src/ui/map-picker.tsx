import { MapPin, X } from "lucide-react-native";
import { useRef, useState } from "react";
import { Modal, StyleSheet, View } from "react-native";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import type { Position } from "../squares";
import { floatShadow, useTheme } from "../theme";
import { BaseMap, MapCredit } from "./base-map";
import { Button, RoundButton } from "./button";
import { Credits } from "./credits";
import { Text } from "./text";

type Props = {
  title: string;
  hint: string;
  /** What the button says once the map can be used. */
  action: string;
  start: Position;
  zoom: number;
  /** Until the map has moved, the button says this instead. Stops a pin landing by mistake. */
  moveFirst?: string;
  onPick: (position: Position) => void;
  onClose: () => void;
};

/** Pick a spot by moving the map under a fixed pin. */
export function MapPicker(props: Props) {
  return (
    <Modal animationType="slide" onRequestClose={props.onClose}>
      <SafeAreaProvider>
        <Picker {...props} />
      </SafeAreaProvider>
    </Modal>
  );
}

/** Further than the map's own rounding when it opens: about 10 metres. */
const isAway = (a: Position, b: Position) =>
  Math.abs(a.latitude - b.latitude) + Math.abs(a.longitude - b.longitude) > 0.0001;

function Picker({ title, hint, action, start, zoom, moveFirst, onPick, onClose }: Props) {
  const centre = useRef(start);
  // The map reports a jump from somewhere else as it opens, which isn't someone moving it.
  const opened = useRef(false);
  const [moved, setMoved] = useState(false);
  const [failed, setFailed] = useState(false);
  const [showCredits, setShowCredits] = useState(false);
  const { colours } = useTheme();
  const insets = useSafeAreaInsets();
  const blocked = failed
    ? "The map couldn’t load"
    : moveFirst !== undefined && !moved
      ? moveFirst
      : undefined;
  return (
    <View style={{ flex: 1, backgroundColor: colours.background }}>
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text accessibilityRole="header" weight={700} size={24}>
            {title}
          </Text>
          <Text size={15} colour={colours.muted}>
            {hint}
          </Text>
        </View>
        <RoundButton label="Close the map" icon={X} onPress={onClose} />
      </View>
      <View style={{ flex: 1 }}>
        <BaseMap
          start={{ center: [start.longitude, start.latitude], zoom }}
          onFailed={setFailed}
          onRetry={() => {
            centre.current = start;
            opened.current = false;
            setMoved(false);
          }}
          onYou={() => setMoved(true)}
          onMove={({ nativeEvent }) => {
            const [longitude, latitude] = nativeEvent.center;
            centre.current = { longitude, latitude };
            const away = isAway(centre.current, start);
            if (!away) opened.current = true;
            else if (opened.current || nativeEvent.userInteraction) setMoved(true);
          }}
        />
        {failed ? null : (
          <View pointerEvents="none" style={styles.middle}>
            {/* Its tip is at the bottom, so the icon sits above the middle. */}
            <View style={[styles.pin, floatShadow, { backgroundColor: colours.accent }]}>
              <MapPin size={26} color={colours.onAccent} />
            </View>
            <View style={[styles.stem, { backgroundColor: colours.accent }]} />
          </View>
        )}
        <MapCredit bottom={12} onPress={() => setShowCredits(true)} />
      </View>
      <View style={{ paddingHorizontal: 20, paddingTop: 14, paddingBottom: insets.bottom + 8 }}>
        <Button
          label={blocked ?? action}
          tone="ink"
          disabled={blocked !== undefined}
          onPress={() => onPick(centre.current)}
        />
      </View>
      {showCredits ? (
        <Modal
          animationType="slide"
          presentationStyle="pageSheet"
          onRequestClose={() => setShowCredits(false)}
        >
          <Credits onClose={() => setShowCredits(false)} />
        </Modal>
      ) : null}
    </View>
  );
}

const pinHeight = 48;
const stemHeight = 12;

const styles = StyleSheet.create({
  header: { flexDirection: "row", gap: 12, paddingHorizontal: 20, paddingBottom: 14 },
  middle: {
    position: "absolute",
    top: "50%",
    left: 0,
    right: 0,
    marginTop: -(pinHeight + stemHeight),
    alignItems: "center",
  },
  pin: {
    width: pinHeight,
    height: pinHeight,
    borderRadius: pinHeight / 2,
    alignItems: "center",
    justifyContent: "center",
  },
  stem: { width: 3, height: stemHeight, borderBottomLeftRadius: 2, borderBottomRightRadius: 2 },
});
