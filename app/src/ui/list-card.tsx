import { useRouter } from "expo-router";
import { Users } from "lucide-react-native";
import { Image, Pressable, StyleSheet, View } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { useProfile } from "../account";
import { type SharedList, useListContent } from "../lists";
import { onPicture } from "../theme";
import { Drawing } from "./drawing";
import { audienceIcons, listPhotos, whoSeesIt } from "./list-row";
import { Text } from "./text";

/** A list as a tall card, for a row of them that you swipe through. */
export function ListCard({ list }: { list: SharedList }) {
  const router = useRouter();
  const me = useProfile()?.id;
  const content = useListContent(list.id);
  const Icon = audienceIcons[list.audience] ?? Users;
  const [photo] = listPhotos(list.id, content);
  const kind = content?.entries[0]?.place.kind;
  const text = whoSeesIt(list, me);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${list.name}, ${text}`}
      onPress={() => router.push({ pathname: "/list/[id]", params: { id: list.id } })}
      style={({ pressed }) => [styles.card, { opacity: pressed ? 0.8 : 1 }]}
    >
      {photo ? (
        <Image source={photo} resizeMode="cover" accessible={false} style={styles.whole} />
      ) : kind ? (
        <Drawing kind={kind} style={styles.whole} />
      ) : null}
      <Svg style={styles.whole} pointerEvents="none">
        <Defs>
          <LinearGradient id="foot" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0.25" stopColor="#0C0F18" stopOpacity={0} />
            <Stop offset="1" stopColor="#0C0F18" stopOpacity={0.9} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#foot)" />
      </Svg>
      <Text
        weight={600}
        size={17}
        colour={onPicture.ink}
        numberOfLines={3}
        maxFontSizeMultiplier={1.3}
      >
        {list.name}
      </Text>
      <View style={styles.line}>
        <Icon size={14} color={onPicture.ink} />
        <Text
          size={14}
          colour={onPicture.ink}
          numberOfLines={1}
          maxFontSizeMultiplier={1.3}
          style={{ flexShrink: 1 }}
        >
          {text}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    width: 152,
    height: 180,
    borderRadius: 22,
    overflow: "hidden",
    justifyContent: "flex-end",
    gap: 3,
    padding: 14,
    // Under the words until there is a picture.
    backgroundColor: onPicture.blue,
  },
  whole: { position: "absolute", top: 0, left: 0, width: 152, height: 180 },
  line: { flexDirection: "row", alignItems: "center", gap: 6 },
});
