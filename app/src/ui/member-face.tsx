import { useState } from "react";
import { Image, View } from "react-native";
import { profilePhotoUri } from "../account";
import { type Group, nameOf, personIn } from "../list-places";
import { facePhoto } from "../lists";
import { useTheme } from "../theme";
import { Text } from "./text";

// The approved design gives each person in a list a colour. The same in dark and light.
const others = ["#F0B45F", "#7FC8A5", "#E58FA8", "#8FC4E8"];
const onOthers = "#1B1A20";

/** The photo of someone in a list, or their first letter. Always beside a name, so it isn't read out. */
export function MemberFace({
  group,
  personId,
  size,
  plain = false,
}: {
  group: Group;
  personId: string;
  size: number;
  /** For the badge on a cup, which already has the colour. */
  plain?: boolean;
}) {
  const { colours } = useTheme();
  const [failed, setFailed] = useState<string>();
  const { me, people, guests = [] } = group;
  const isMe = personId === me;
  const person = personIn(group, personId);
  const isGuest = guests.some(({ id }) => id === personId);
  const mine = isMe ? profilePhotoUri() : undefined;
  const source = mine
    ? { uri: mine }
    : person && facePhoto(person, group.isPublic || isGuest ? group.listId : undefined);
  const shape = { width: size, height: size, borderRadius: size / 2 };
  if (source && failed !== source.uri) {
    return (
      <Image
        testID="member-photo"
        source={source}
        onError={() => setFailed(source.uri)}
        accessible={false}
        style={[{ backgroundColor: colours.card }, shape]}
      />
    );
  }
  const place = [...people, ...guests]
    .filter(({ id }) => id !== me)
    .findIndex(({ id }) => id === personId);
  const [background, ink] = plain
    ? [colours.ink, colours.background]
    : isMe
      ? [colours.accent, colours.onAccent]
      : [others[Math.max(place, 0) % others.length], onOthers];
  // Your own letter comes from your name, not from "You".
  const name = person?.name ?? nameOf(group, personId);
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        shape,
        { alignItems: "center", justifyContent: "center", backgroundColor: background },
      ]}
    >
      <Text weight={600} size={Math.round(size * 0.42)} colour={ink} maxFontSizeMultiplier={1}>
        {[...name.trim()][0]?.toLocaleUpperCase("en-GB") ?? "?"}
      </Text>
    </View>
  );
}

/** A few faces that overlap, and how many more there are. */
export function FaceStack({
  group,
  ids,
  size,
  most = 3,
  edge,
}: {
  group: Group;
  ids: string[];
  size: number;
  most?: number;
  /** The colour behind them, which keeps them apart. */
  edge: string;
}) {
  const { colours } = useTheme();
  const more = ids.length - most;
  const ring = { borderWidth: 2, borderColor: edge, borderRadius: size / 2 + 2 };
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ flexDirection: "row" }}
    >
      {ids.slice(0, most).map((id, index) => (
        <View key={id} style={[ring, index > 0 && { marginLeft: -size * 0.3 }]}>
          <MemberFace group={group} personId={id} size={size} />
        </View>
      ))}
      {more > 0 ? (
        <View
          style={[
            ring,
            {
              marginLeft: -size * 0.3,
              width: size + 4,
              height: size + 4,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: colours.ink,
            },
          ]}
        >
          <Text
            weight={600}
            size={Math.round(size * 0.36)}
            colour={colours.background}
            maxFontSizeMultiplier={1}
          >
            +{more}
          </Text>
        </View>
      ) : null}
    </View>
  );
}
