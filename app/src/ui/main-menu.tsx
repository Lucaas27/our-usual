import { useRouter } from "expo-router";
import type { BottomTabBarProps } from "expo-router/js-tabs";
import {
  BookOpen,
  CircleUserRound,
  Compass,
  type LucideIcon,
  Plus,
  Soup,
} from "lucide-react-native";
import { useEffect } from "react";
import { AppState, Pressable, StyleSheet, View } from "react-native";
import { useProfile } from "../account";
import { refreshLists, useLists } from "../lists";
import { useTheme } from "../theme";
import { discoverPages, lastDiscoverPage } from "./discover-top";
import { Text } from "./text";

type Item = { pages: readonly string[]; label: string; spoken?: string; icon: LucideIcon };
const before: Item[] = [
  { pages: ["index"], label: "Diary", icon: BookOpen },
  { pages: discoverPages, label: "Discover", icon: Compass },
];
const after: Item[] = [
  { pages: ["taste"], label: "Taste", spoken: "Your taste", icon: Soup },
  { pages: ["profile"], label: "Profile", spoken: "Your profile", icon: CircleUserRound },
];

/** Stays at the bottom of the four main pages, with the button to log a visit in the middle. */
export function MainMenu({ state, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const { colours } = useTheme();
  const router = useRouter();
  const hasNews = useNews();
  const open = state.routes[state.index]?.name;
  const show = (item: Item) => (
    <Tab
      key={item.label}
      {...item}
      selected={item.pages.some((name) => name === open)}
      hasNews={item.pages === discoverPages && hasNews}
      onPress={() => {
        const page =
          item.pages.find((name) => name === open) ??
          (item.pages === discoverPages ? lastDiscoverPage() : item.pages[0]);
        const route = state.routes.find(({ name }) => name === page);
        if (!route) return;
        const event = emitter.emit({
          type: "tabPress",
          target: route.key,
          canPreventDefault: true,
        });
        if (!event.defaultPrevented) navigateToTab(route.key);
      }}
    />
  );
  return (
    <View
      style={[
        styles.menu,
        {
          paddingBottom: Math.max(insets.bottom - 8, 8),
          backgroundColor: colours.background,
          borderColor: colours.card,
        },
      ]}
    >
      {before.map(show)}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Log a visit"
        onPress={() => router.push("/log")}
        style={({ pressed }) => [
          styles.log,
          {
            backgroundColor: colours.accent,
            borderColor: colours.card,
            opacity: pressed ? 0.8 : 1,
          },
        ]}
      >
        <Plus size={28} color={colours.onAccent} strokeWidth={2.5} />
      </Pressable>
      {after.map(show)}
    </View>
  );
}

function Tab({
  label,
  spoken = label,
  icon: Icon,
  selected,
  hasNews,
  onPress,
}: Item & { selected: boolean; hasNews: boolean; onPress: () => void }) {
  const { colours } = useTheme();
  const colour = selected ? colours.accent : colours.muted;
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={hasNews ? `${spoken}, something new` : spoken}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={styles.tab}
    >
      <View>
        <Icon size={24} color={colour} />
        {hasNews ? (
          <View
            style={[
              styles.news,
              { backgroundColor: colours.highlight, borderColor: colours.background },
            ]}
          />
        ) : null}
      </View>
      <Text weight={600} size={12} colour={colour} maxFontSizeMultiplier={1.2} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Asks for the lists again when the app opens, so the dot can show before anyone looks there. */
function useNews() {
  const me = useProfile()?.id;
  const { lists, invitations } = useLists();
  useEffect(() => {
    if (!me) return;
    // Without signal, the dot stays as it was.
    const look = () => void refreshLists().catch(() => undefined);
    look();
    const back = AppState.addEventListener("change", (state) => {
      if (state === "active") look();
    });
    return () => back.remove();
  }, [me]);
  return invitations.length > 0 || lists.some(({ news }) => news > 0);
}

const styles = StyleSheet.create({
  menu: {
    flexDirection: "row",
    alignItems: "center",
    paddingTop: 6,
    paddingHorizontal: 6,
    borderTopWidth: 1,
  },
  tab: { flex: 1, minHeight: 50, alignItems: "center", justifyContent: "center", gap: 4 },
  news: {
    position: "absolute",
    top: -4,
    right: -7,
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
  },
  // Stands a little above the menu.
  log: {
    width: 64,
    height: 64,
    marginTop: -18,
    marginHorizontal: 6,
    borderRadius: 32,
    borderWidth: 5,
    alignItems: "center",
    justifyContent: "center",
  },
});
