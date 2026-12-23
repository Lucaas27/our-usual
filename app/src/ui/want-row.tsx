import { Link } from "expo-router";
import { Pressable, View } from "react-native";
import { addressToTellApart, type Want } from "../places";
import { useTheme } from "../theme";
import { Drawing } from "./drawing";
import { Text } from "./text";
import { WantMark } from "./want-mark";

export function WantRow({ want }: { want: Want }) {
  const { colours } = useTheme();
  return (
    <Link href={{ pathname: "/place/[id]", params: { id: want.id } }} asChild>
      <Pressable
        accessibilityRole="button"
        style={{ flexDirection: "row", alignItems: "center", gap: 14 }}
      >
        <Drawing kind={want.kind} style={{ width: 72, height: 72, borderRadius: 20 }} />
        <View style={{ flex: 1, gap: 3 }}>
          <Text weight={600} size={17}>
            {want.name}
          </Text>
          <Text size={15} colour={colours.muted}>
            {[want.kind, addressToTellApart(want)].filter(Boolean).join(", ")}
          </Text>
          {want.note ? (
            <Text size={15} colour={colours.muted} numberOfLines={1}>
              {want.note}
            </Text>
          ) : null}
        </View>
        <WantMark />
      </Pressable>
    </Link>
  );
}
