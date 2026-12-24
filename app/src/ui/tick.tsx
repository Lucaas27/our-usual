import { Check } from "lucide-react-native";
import { StyleSheet, View } from "react-native";
import { useTheme } from "../theme";

/** The circle at the end of a row that can be ticked. The row itself says it to screen readers. */
export function Tick({ checked }: { checked: boolean }) {
  const { colours } = useTheme();
  return (
    <View
      style={[
        styles.tick,
        checked
          ? { backgroundColor: colours.accent, borderColor: colours.accent }
          : { borderColor: colours.muted },
      ]}
    >
      {checked ? <Check size={17} color={colours.onAccent} strokeWidth={3} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  tick: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
});
