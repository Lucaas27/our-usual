import { useEffect, useRef } from "react";
import { Alert } from "react-native";
import { type Profile, useProfile } from "../account";
import { useTheme } from "../theme";

const both =
  "Nobody else can see what you share, and you can’t see what other people share. Your diary is still yours: you can add to it, and it saves to your account.";

/** What to tell someone we stopped from sharing. */
export const suspensions: Record<
  NonNullable<Profile["suspended"]>,
  { title: string; words: string }
> = {
  suspended: {
    title: "Your account is suspended",
    words: `${both} If you think this is a mistake, write to us from Settings.`,
  },
  banned: {
    title: "You’re banned from sharing",
    words: `${both} This is for good, and deleting your account won’t undo it. If you think it’s a mistake, write to us from Settings.`,
  },
};

/** Tells them once, when this phone first hears of it. After that, their profile says so. */
export function useSuspensionAlert() {
  const { isDark } = useTheme();
  const suspended = useProfile()?.suspended ?? undefined;
  const known = useRef(suspended);
  useEffect(() => {
    if (suspended && suspended !== known.current) {
      const { title, words } = suspensions[suspended];
      Alert.alert(title, words, undefined, { userInterfaceStyle: isDark ? "dark" : "light" });
    }
    known.current = suspended;
  }, [suspended, isDark]);
}
