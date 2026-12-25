import {
  Image,
  type ImageStyle,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native";
import { useIsComing, useIsMissing } from "../outbox";
import { photoUri } from "../photos";
import type { Kind } from "../places";
import { useTheme } from "../theme";
import { Drawing } from "./drawing";

/** A saved photo. Without a label it is hidden from screen readers, for when the place is named beside it. */
export function Photo({
  name,
  kind,
  label,
  style,
}: {
  name: string;
  /** The place's, for a drawing if the photo never arrived. Without it, the space stays empty. */
  kind?: Kind;
  label?: string;
  style: StyleProp<ImageStyle>;
}) {
  const { colours } = useTheme();
  const isComing = useIsComing(name);
  const isMissing = useIsMissing(name);
  // Once it arrives, the picture is drawn for the first time, because it wouldn't try again.
  if (isComing || isMissing) {
    return (
      <View
        accessible={label !== undefined}
        accessibilityLabel={label && `${label}, ${isComing ? "still on its way" : "missing"}`}
        style={[
          { backgroundColor: colours.card, overflow: "hidden" },
          style as StyleProp<ViewStyle>,
        ]}
      >
        {isMissing && kind ? <Drawing kind={kind} style={StyleSheet.absoluteFill} /> : null}
      </View>
    );
  }
  return (
    <Image
      source={{ uri: photoUri(name) }}
      resizeMode="cover"
      accessible={label !== undefined}
      accessibilityRole="image"
      accessibilityLabel={label}
      style={[{ backgroundColor: colours.card }, style]}
    />
  );
}
