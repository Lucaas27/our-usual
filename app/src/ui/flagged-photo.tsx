import { useRouter } from "expo-router";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import type { FlaggedPhoto as Flagged } from "../account";
import { useTheme } from "../theme";
import { Text } from "./text";

/** Tells someone that others can't see a photo of theirs, beside it, and lets them ask us why. */
export function FlaggedPhoto({
  flagged: { id, asked },
  children,
}: {
  flagged: Flagged;
  /** The photo, small, unless it is on the screen already. */
  children?: ReactNode;
}) {
  const { colours } = useTheme();
  const router = useRouter();
  return (
    <View style={styles.row}>
      {children}
      <View style={{ flex: 1 }}>
        <Text size={15} colour={colours.muted} style={{ lineHeight: 21 }}>
          This photo can’t be shared because it may contain nudity. If we got this wrong, you can
          ask us to look again.
        </Text>
        {asked ? (
          <Text size={15} weight={600} style={styles.asked}>
            You’ve asked us to look again.
          </Text>
        ) : (
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push({ pathname: "/contact", params: { photo: id } })}
            style={styles.ask}
          >
            <Text weight={600} colour={colours.accent}>
              Ask us to look again
            </Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: 12 },
  ask: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
  asked: { paddingVertical: 8 },
});
