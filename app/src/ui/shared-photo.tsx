import { File } from "expo-file-system";
import { type ReactNode, useMemo, useState } from "react";
import { Image, type ImageStyle, type StyleProp } from "react-native";
import type { Group } from "../list-places";
import { entryPhoto } from "../lists";
import { photoUri } from "../photos";
import { useTheme } from "../theme";

type Shot = { personId: string; id: string; photo: string };

/** Your own are on this phone already, unless another one of yours took them. */
function sourceOf({ listId, me }: Group, { photo, ...entry }: Shot) {
  if (entry.personId === me) {
    const { uri, exists } = new File(photoUri(photo));
    if (exists) return { uri };
  }
  return entryPhoto({ listId, ...entry }, photo);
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
  style,
}: {
  group: Group;
  shots: Shot[];
  fallback?: ReactNode;
  /** Without one it is hidden from screen readers, for when the place is named beside it. */
  label?: string;
  style: StyleProp<ImageStyle>;
}) {
  const { colours } = useTheme();
  const [failed, setFailed] = useState<{ asOf?: number; photos: string[] }>({ photos: [] });
  const missing = failed.asOf === group.asOf ? failed.photos : [];
  const shot = shots.find(({ photo }) => !missing.includes(photo));
  const source = useMemo(() => shot && sourceOf(group, shot), [group, shot]);
  if (!shot || !source) return fallback;
  return (
    <Image
      key={source.uri}
      testID="shared-photo"
      source={source}
      onError={() => setFailed({ asOf: group.asOf, photos: [...missing, shot.photo] })}
      resizeMode="cover"
      accessible={label !== undefined}
      accessibilityRole="image"
      accessibilityLabel={label}
      style={[{ backgroundColor: colours.card }, style]}
    />
  );
}
