import { Check, Plus } from "lucide-react-native";
import { Pressable, StyleSheet, View } from "react-native";
import type { SharedPlace } from "../list-places";
import { samePlace, saveWant, usePlaces, useWants } from "../places";
import { useTheme } from "../theme";
import { Text } from "./text";
import { useWork } from "./work";

/** Saves a place from someone else's public list, or says that this person has it already. */
export function WantToTry({ place }: { place: SharedPlace["place"] }) {
  const { colours } = useTheme();
  const { busy, problem, run } = useWork();
  const been = usePlaces().some((mine) => samePlace(mine, place));
  const wanted = useWants().some((mine) => samePlace(mine, place));
  return (
    <>
      {been || wanted ? (
        <View style={styles.save}>
          <Check size={18} color={colours.muted} strokeWidth={2.5} />
          <Text weight={600} size={16} colour={colours.muted}>
            {been ? "You’ve been" : "On your want to try list"}
          </Text>
        </View>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Want to try ${place.name}`}
          accessibilityState={{ disabled: busy }}
          disabled={busy}
          onPress={() => run(async () => saveWant(place))}
          style={styles.save}
        >
          <Plus size={18} color={colours.accent} strokeWidth={2.5} />
          <Text weight={600} size={16} colour={colours.accent}>
            Want to try
          </Text>
        </Pressable>
      )}
      {problem ? (
        <Text accessibilityRole="alert" size={15}>
          {problem}
        </Text>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  save: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8 },
});
