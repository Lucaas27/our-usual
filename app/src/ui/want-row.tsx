import { Link } from "expo-router";
import { Bookmark } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { addressToTellApart, type Want } from "../places";
import { useTheme } from "../theme";
import { Text } from "./text";

export function WantRow({ want }: { want: Want }) {
  const { colours } = useTheme();
  return (
    <Link href={{ pathname: "/place/[id]", params: { id: want.id } }} asChild>
      <Pressable
        accessibilityRole="button"
        style={{
          flexDirection: "row",
          gap: 14,
          paddingVertical: 14,
          borderTopWidth: 1,
          borderColor: colours.saucer,
        }}
      >
        <View style={{ flex: 1, gap: 3 }}>
          <Text weight={600} size={18}>
            {want.name}
          </Text>
          <Text size={15} colour={colours.muted}>
            {[want.kind, addressToTellApart(want)].filter(Boolean).join(", ")}
          </Text>
          {want.note ? (
            <Text numberOfLines={2} style={{ marginTop: 2 }}>
              {want.note}
            </Text>
          ) : null}
        </View>
        <Bookmark size={22} color={colours.highlight} />
      </Pressable>
    </Link>
  );
}
