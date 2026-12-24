import { Image, type ImageStyle, type StyleProp, View, type ViewStyle } from "react-native";
import { useIsComing } from "../outbox";
import { photoUri } from "../photos";
import { useTheme } from "../theme";

/** A saved photo. Without a label it is hidden from screen readers, for when the place is named beside it. */
export function Photo({
  name,
  label,
  style,
}: {
  name: string;
  label?: string;
  style: StyleProp<ImageStyle>;
}) {
  const { colours } = useTheme();
  // Once it arrives, the picture is drawn for the first time, because it wouldn't try again.
  if (useIsComing(name)) {
    return (
      <View
        accessible={label !== undefined}
        accessibilityLabel={label && `${label}, still on its way`}
        style={[{ backgroundColor: colours.card }, style as StyleProp<ViewStyle>]}
      />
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
