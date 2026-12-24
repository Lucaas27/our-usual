import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { onPicture, useTheme } from "../theme";
import { Rim, Saucers } from "./rim";
import { Text } from "./text";

/** Room for the buttons at the top, with the name and the face below them. */
export const useProfileHeight = () => useSafeAreaInsets().top + 160;

/** The top of a profile, yours or someone else's: a photo that ends in a rim, with who it is on it. */
export function ProfileTop({
  name,
  text,
  photo,
  face,
  onFace,
}: {
  name?: string;
  text?: string;
  photo?: ReactNode;
  face?: ReactNode;
  /** Makes the face a button, for changing your own. */
  onFace?: () => void;
}) {
  const { colours } = useTheme();
  const height = useProfileHeight();
  const ring = [styles.ring, { backgroundColor: colours.background }];
  return (
    <Rim height={height} picture={photo ?? <Saucers />} shaded={photo !== undefined}>
      <View pointerEvents="box-none" style={styles.row}>
        <View pointerEvents="none" style={styles.words}>
          {name ? (
            <Text
              accessibilityRole="header"
              weight={600}
              size={name.length > 14 ? 28 : 36}
              colour={onPicture.ink}
              numberOfLines={2}
              maxFontSizeMultiplier={1.2}
            >
              {name}
            </Text>
          ) : null}
          {text ? (
            <Text size={15} colour={onPicture.ink} maxFontSizeMultiplier={1.3}>
              {text}
            </Text>
          ) : null}
        </View>
        {!face ? null : onFace ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Change your name and photo"
            onPress={onFace}
            style={({ pressed }) => [ring, { opacity: pressed ? 0.8 : 1 }]}
          >
            {face}
          </Pressable>
        ) : (
          <View style={ring}>{face}</View>
        )}
      </View>
    </Rim>
  );
}

const styles = StyleSheet.create({
  row: {
    flex: 1,
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 12,
    paddingHorizontal: 20,
    paddingBottom: 12,
  },
  words: { flex: 1, gap: 4, paddingBottom: 4 },
  ring: { padding: 7, borderRadius: 45, marginRight: -6 },
});
