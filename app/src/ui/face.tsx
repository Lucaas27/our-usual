import { Image, type ImageURISource, View } from "react-native";
import { useTheme } from "../theme";
import { Text } from "./text";

/**
 * Someone's photo, or the first letter of their name until there is one. The photo is a file on this
 * phone, or what `facePhoto` gives for someone else.
 */
export function Face({
  name,
  photo,
  size,
  isMe = false,
}: {
  name: string;
  photo?: string | ImageURISource;
  size: number;
  /** Whoever is holding the phone has the colour they have in lists. */
  isMe?: boolean;
}) {
  const { colours } = useTheme();
  const shape = { width: size, height: size, borderRadius: size / 2 };
  if (photo)
    return (
      <Image
        testID="face-photo"
        source={typeof photo === "string" ? { uri: photo } : photo}
        style={shape}
        accessible={false}
      />
    );
  return (
    <View
      style={[
        shape,
        {
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: isMe ? colours.accent : colours.highlight,
        },
      ]}
    >
      <Text
        weight={600}
        size={Math.round(size * 0.42)}
        colour={isMe ? colours.onAccent : colours.onHighlight}
        maxFontSizeMultiplier={1}
      >
        {[...name.trim()][0]?.toUpperCase() ?? "?"}
      </Text>
    </View>
  );
}
