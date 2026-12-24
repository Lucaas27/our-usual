import { Ellipsis } from "lucide-react-native";
import { ActionSheetIOS, Pressable } from "react-native";
import { useTheme } from "../theme";

type Choice = { text: string; isDestructive?: boolean; onPress: () => void };

/** Opens the phone's own list of things to do. */
export function useChoices() {
  const { isDark } = useTheme();
  return (choices: Choice[]) =>
    ActionSheetIOS.showActionSheetWithOptions(
      {
        options: [...choices.map(({ text }) => text), "Cancel"],
        cancelButtonIndex: choices.length,
        destructiveButtonIndex: choices.flatMap(({ isDestructive }, index) =>
          isDestructive ? [index] : [],
        ),
        userInterfaceStyle: isDark ? "dark" : "light",
      },
      (index) => choices[index]?.onPress(),
    );
}

/** Three dots beside something of someone else's. */
export function Dots({
  label,
  choices,
  disabled = false,
}: {
  label: string;
  choices: Choice[];
  disabled?: boolean;
}) {
  const { colours } = useTheme();
  const choose = useChoices();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={() => choose(choices)}
      style={{
        width: 44,
        height: 44,
        alignItems: "center",
        justifyContent: "center",
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <Ellipsis size={20} color={colours.muted} />
    </Pressable>
  );
}
