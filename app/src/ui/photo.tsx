import { Image, type ImageStyle, type StyleProp } from "react-native";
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
