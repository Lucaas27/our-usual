import { useRouter } from "expo-router";
import { Bookmark, X } from "lucide-react-native";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import type { Nearby } from "../nearby";
import { today, type Want } from "../places";
import { distance } from "../search-area";
import { readSetting, saveSetting } from "../settings";
import { useTheme } from "../theme";
import { Sheet } from "./sheet";
import { Text } from "./text";

/** Says which places to try are a short walk away, and opens them. Hiding it lasts for the day. */
export function NearbyLine({ nearby }: { nearby: Nearby[] }) {
  const { colours } = useTheme();
  const router = useRouter();
  const [hiddenOn, setHiddenOn] = useState(() => readSetting("nearby-hidden"));
  const [isOpen, setIsOpen] = useState(false);
  const [first, ...others] = nearby;
  if (!first || hiddenOn === today()) return null;

  const show = ({ id }: Want) => {
    setIsOpen(false);
    router.push({ pathname: "/place/[id]", params: { id } });
  };
  const hide = () => {
    saveSetting("nearby-hidden", today());
    setHiddenOn(today());
  };
  return (
    <View style={[styles.line, { backgroundColor: colours.card }]}>
      <Pressable
        accessibilityRole="button"
        onPress={() => (others.length > 0 ? setIsOpen(true) : show(first.want))}
        style={({ pressed }) => [styles.words, { opacity: pressed ? 0.8 : 1 }]}
      >
        <Bookmark size={20} color={colours.highlight} />
        <Text weight={500} size={16} style={{ flex: 1, lineHeight: 22 }}>
          {others.length > 0
            ? `${nearby.length} places you want to try are a short walk away`
            : `${first.want.name}, which you want to try, is a short walk away`}
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Hide until tomorrow"
        onPress={hide}
        style={styles.hide}
      >
        <X size={18} color={colours.muted} />
      </Pressable>
      {isOpen ? (
        <Sheet title="A short walk away" onClose={() => setIsOpen(false)}>
          {nearby.map(({ want, metres }) => (
            <Pressable
              key={want.id}
              accessibilityRole="button"
              onPress={() => show(want)}
              style={({ pressed }) => [
                styles.place,
                { borderColor: colours.saucer, opacity: pressed ? 0.8 : 1 },
              ]}
            >
              <View style={{ flex: 1, gap: 3 }}>
                <Text weight={600} size={18}>
                  {want.name}
                </Text>
                <Text size={15} colour={colours.muted}>
                  {[want.kind, want.address].filter(Boolean).join(", ")}
                </Text>
              </View>
              <Text size={15} colour={colours.muted}>
                {distance(metres)}
              </Text>
            </Pressable>
          ))}
        </Sheet>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  line: {
    marginHorizontal: 20,
    marginTop: 14,
    marginBottom: 6,
    borderRadius: 18,
    flexDirection: "row",
    alignItems: "center",
  },
  words: {
    flex: 1,
    minHeight: 52,
    paddingVertical: 10,
    paddingLeft: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  hide: { width: 48, minHeight: 48, alignItems: "center", justifyContent: "center" },
  place: {
    minHeight: 64,
    paddingVertical: 12,
    borderTopWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
});
