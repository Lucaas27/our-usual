import { File } from "expo-file-system";
import { type ReactNode, useMemo, useState } from "react";
import {
  Image,
  type ImageStyle,
  Pressable,
  type StyleProp,
  StyleSheet,
  type ViewStyle,
} from "react-native";
import type { Group } from "../list-places";
import { entryPhoto } from "../lists";
import { photoUri } from "../photos";
import { useTheme } from "../theme";

export type Shot = { personId: string; id: string; photo: string };

/** Your own are on this phone already, unless another one of yours took them. */
export function sourceOf({ listId, me, isPublic }: Group, { photo, ...entry }: Shot) {
  if (entry.personId === me) {
    const { uri, exists } = new File(photoUri(photo));
    if (exists) return { uri };
  }
  return entryPhoto({ listId, ...entry }, photo, isPublic);
}

/**
 * The first of these photos that can be shown, and the fallback if none can: its author's phone
 * may not have sent it yet, or there may be no signal. Tries again when the list has a new answer.
 */
export function SharedPhoto({
  group,
  shots,
  fallback = null,
  label,
  onPress,
  style,
}: {
  group: Group;
  shots: Shot[];
  fallback?: ReactNode;
  /** Without one it is hidden from screen readers, for when the place is named beside it. */
  label?: string;
  /** Makes it a button, which says which of the photos is the one that shows. */
  onPress?: (shot: Shot) => void;
  style: StyleProp<ImageStyle>;
}) {
  const { colours } = useTheme();
  const [failed, setFailed] = useState<{ asOf?: number; photos: string[] }>({ photos: [] });
  const missing = failed.asOf === group.asOf ? failed.photos : [];
  const shot = shots.find(({ photo }) => !missing.includes(photo));
  const source = useMemo(() => shot && sourceOf(group, shot), [group, shot]);
  if (!shot || !source) return fallback;
  const picture = (
    <Image
      key={source.uri}
      testID="shared-photo"
      source={source}
      onError={() => setFailed({ asOf: group.asOf, photos: [...missing, shot.photo] })}
      resizeMode="cover"
      accessible={!onPress && label !== undefined}
      accessibilityRole="image"
      accessibilityLabel={onPress ? undefined : label}
      style={[{ backgroundColor: colours.card }, onPress ? StyleSheet.absoluteFill : style]}
    />
  );
  if (!onPress) return picture;
  return (
    <Pressable
      accessibilityRole="imagebutton"
      accessibilityLabel={label}
      onPress={() => onPress(shot)}
      style={[style as StyleProp<ViewStyle>, { overflow: "hidden" }]}
    >
      {picture}
    </Pressable>
  );
}
