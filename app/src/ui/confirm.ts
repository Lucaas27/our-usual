import { Alert } from "react-native";
import { useTheme } from "../theme";

/** Asks before something that others would notice, or that can't be undone. */
export function useConfirm() {
  const { isDark } = useTheme();
  return (title: string, text: string, action: string, then: () => void, keep = "Cancel") =>
    Alert.alert(
      title,
      text,
      [
        { text: keep, style: "cancel" },
        { text: action, style: "destructive", onPress: then },
      ],
      { userInterfaceStyle: isDark ? "dark" : "light" },
    );
}
