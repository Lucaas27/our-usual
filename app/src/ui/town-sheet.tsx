import { useDeferredValue, useMemo, useState } from "react";
import { Pressable, StyleSheet } from "react-native";
import { findTowns, type Town } from "../towns";
import { useTheme } from "../theme";
import { Field } from "./field";
import { Sheet } from "./sheet";
import { Text } from "./text";

/** Finds a UK town by its name. */
export function TownSheet({
  onTown,
  onClose,
}: {
  onTown: (town: Town) => void;
  onClose: () => void;
}) {
  const { colours } = useTheme();
  const [text, setText] = useState("");
  // Typing goes ahead of the results, so no letter is lost.
  const looked = useDeferredValue(text);
  const found = useMemo(() => findTowns(looked), [looked]);
  return (
    <Sheet title="Which town?" onClose={onClose}>
      <Field
        label="Town"
        value={text}
        onChangeText={setText}
        placeholder="Such as York"
        autoCorrect={false}
        autoFocus
        returnKeyType="search"
      />
      {found.map((town) => (
        <Pressable
          key={`${town.name}, ${town.county}`}
          accessibilityRole="button"
          accessibilityLabel={[town.name, town.county].filter(Boolean).join(", ")}
          onPress={() => onTown(town)}
          style={styles.town}
        >
          <Text weight={600} size={17}>
            {town.name}
          </Text>
          {town.county ? (
            <Text size={14} colour={colours.muted}>
              {town.county}
            </Text>
          ) : null}
        </Pressable>
      ))}
      {found.length === 0 ? (
        <Text accessibilityLiveRegion="polite" colour={colours.muted}>
          No UK town by that name. Try a bigger one nearby.
        </Text>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  town: { minHeight: 52, justifyContent: "center", gap: 1 },
});
