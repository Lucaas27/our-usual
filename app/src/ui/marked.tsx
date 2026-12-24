import { StyleSheet } from "react-native";
import { markMatches } from "../diary-search";
import { useTheme } from "../theme";
import { Text } from "./text";

/** The text, with what was typed picked out in colour and weight. */
export function Marked({ text, typed }: { text: string; typed: string }) {
  const { colours } = useTheme();
  return markMatches(text, typed).map((part, index) =>
    part.matches ? (
      <Text
        // The parts are only ever drawn again in the same order.
        key={index}
        weight={600}
        colour={colours.accent}
        style={styles.marked}
      >
        {part.text}
      </Text>
    ) : (
      part.text
    ),
  );
}

const styles = StyleSheet.create({
  // Undefined sizes let it take the size of the text around it.
  marked: { fontSize: undefined, letterSpacing: undefined },
});
