import { useFocusEffect, useRouter } from "expo-router";
import { type ReactNode, useCallback } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { readSetting, saveSetting } from "../settings";
import { useTheme } from "../theme";
import { Text } from "./text";

/** The two pages under Discover in the menu. */
export const discoverPages = ["lists", "public"] as const;
type DiscoverPage = (typeof discoverPages)[number];
const names: Record<DiscoverPage, string> = { lists: "My lists", public: "Public lists" };

/** The one looked at last, on this phone only. */
export const lastDiscoverPage = (): DiscoverPage =>
  readSetting("discover") === "public" ? "public" : "lists";

/** The same top for both pages, so that going from one to the other looks like changing tabs. */
export function DiscoverTop({ page, children }: { page: DiscoverPage; children?: ReactNode }) {
  const { colours } = useTheme();
  const router = useRouter();
  useFocusEffect(
    useCallback(() => {
      if (lastDiscoverPage() !== page) saveSetting("discover", page);
    }, [page]),
  );
  return (
    <View style={{ gap: 10 }}>
      <View style={styles.top}>
        <Text accessibilityRole="header" weight={600} size={30} style={styles.title}>
          Discover
        </Text>
        {children}
      </View>
      <View style={styles.tabs}>
        {discoverPages.map((option) => {
          const selected = option === page;
          return (
            <Pressable
              key={option}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              onPress={() => selected || router.navigate(`/${option}`)}
              style={styles.tab}
            >
              <Text weight={600} size={17} colour={selected ? colours.ink : colours.muted}>
                {names[option]}
              </Text>
              <View
                style={[
                  styles.underline,
                  { backgroundColor: selected ? colours.accent : "transparent" },
                ]}
              />
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  top: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 12 },
  title: { flex: 1, lineHeight: 36 },
  // One above the other when large text leaves no room.
  tabs: { flexDirection: "row", flexWrap: "wrap", columnGap: 28 },
  tab: { minHeight: 44, justifyContent: "center" },
  underline: { height: 3, borderRadius: 2, marginTop: 6 },
});
