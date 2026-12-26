import { ChevronRight, Link2 } from "lucide-react-native";
import { Pressable, StyleSheet, View } from "react-native";
import { openPage } from "../link";
import { useTheme } from "../theme";
import { siteOf } from "../web-link";
import { TextButton } from "./place-search";
import { Text } from "./text";

const label = "Where I saw this";

/** The web page where someone saw a place, on the place's own page. It opens over the app. */
export function SawThis({ link }: { link: string }) {
  const { colours } = useTheme();
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${label}, ${siteOf(link)}`}
      onPress={() => void openPage(link)}
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: colours.card, opacity: pressed ? 0.8 : 1 },
      ]}
    >
      <Words link={link} />
      <ChevronRight size={18} color={colours.muted} />
    </Pressable>
  );
}

/** The same page while the place is being added, when it can still be left out. */
export function SharedLink({ link, onRemove }: { link: string; onRemove: () => void }) {
  const { colours } = useTheme();
  return (
    <View style={[styles.row, { backgroundColor: colours.card }]}>
      <Words link={link} />
      <TextButton label="Remove" accessibilityLabel="Remove the link" onPress={onRemove} />
    </View>
  );
}

function Words({ link }: { link: string }) {
  const { colours } = useTheme();
  return (
    <>
      <Link2 size={22} color={colours.accent} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text weight={600}>{label}</Text>
        <Text size={15} colour={colours.muted} numberOfLines={1}>
          {siteOf(link)}
        </Text>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 64,
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 20,
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
});
