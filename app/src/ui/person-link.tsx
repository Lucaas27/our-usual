import { useRouter } from "expo-router";
import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
import { useProfile } from "../account";

/** Someone's face and name, which open their profile unless they are you or `isOff`. */
export function PersonLink({
  personId,
  label,
  isOff = false,
  isOnSheet = false,
  children,
}: {
  personId: string;
  label: string;
  isOff?: boolean;
  /** The profile takes the place of the sheet, or it would open as another one on top. */
  isOnSheet?: boolean;
  children: ReactNode;
}) {
  const router = useRouter();
  const isMe = useProfile()?.id === personId;
  const style = { flex: 1, flexDirection: "row", alignItems: "center", gap: 12 } as const;
  if (isMe || isOff) {
    return (
      <View accessible accessibilityLabel={label} style={style}>
        {children}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint="Opens their profile"
      onPress={() => {
        const profile = { pathname: "/person/[id]", params: { id: personId } } as const;
        if (isOnSheet) router.replace(profile);
        else router.push(profile);
      }}
      style={({ pressed }) => [style, { opacity: pressed ? 0.8 : 1 }]}
    >
      {children}
    </Pressable>
  );
}
