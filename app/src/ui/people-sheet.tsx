import { Check } from "lucide-react-native";
import { useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { sameName, usePeople } from "../places";
import { useTheme } from "../theme";
import { Button } from "./button";
import { Sheet } from "./sheet";
import { Text } from "./text";

/** Say who else was there. Names come from earlier visits, or are typed. Never from Contacts. */
export function PeopleSheet({
  people,
  onPeople,
  onClose,
}: {
  people: string[];
  onPeople: (people: string[]) => void;
  onClose: () => void;
}) {
  const known = usePeople();
  // Names typed here stay in the list when they're unticked, in case that was a slip.
  const [typed, setTyped] = useState(() =>
    people.filter((name) => !known.some((person) => sameName(person.name, name))),
  );
  const [text, setText] = useState("");
  const { colours, isDark } = useTheme();
  const all = [...typed.map((name) => ({ name, visits: 0 })), ...known];
  const isThere = (name: string) => people.some((other) => sameName(other, name));

  const add = (typedName = text) => {
    const name = typedName.trim();
    setText("");
    if (!name || isThere(name)) return;
    const match = all.find((person) => sameName(person.name, name));
    if (!match) setTyped((current) => [name, ...current]);
    onPeople([...people, match?.name ?? name]);
  };
  const finish = () => {
    add();
    onClose();
  };

  return (
    <Sheet
      title="Who was I with?"
      onClose={finish}
      footer={<Button label="Done" onPress={finish} style={{ borderRadius: 18 }} />}
    >
      <TextInput
        accessibilityLabel="Add a name"
        placeholder="Add a name"
        placeholderTextColor={colours.muted}
        selectionColor={colours.accent}
        keyboardAppearance={isDark ? "dark" : "light"}
        maxFontSizeMultiplier={1.6}
        value={text}
        onChangeText={setText}
        // Quick typing can reach here before the last letter reaches `text`.
        onSubmitEditing={({ nativeEvent }) => add(nativeEvent.text)}
        submitBehavior="submit"
        returnKeyType="done"
        autoCapitalize="words"
        autoCorrect={false}
        maxLength={50}
        style={[styles.input, { backgroundColor: colours.card, color: colours.ink }]}
      />
      {all.length === 0 ? (
        <Text colour={colours.muted}>
          Type a name once and it will be here next time. Only you can see these names.
        </Text>
      ) : null}
      {all.map(({ name, visits }) => {
        const checked = isThere(name);
        return (
          <Pressable
            key={name}
            accessibilityRole="checkbox"
            accessibilityLabel={name}
            accessibilityState={{ checked }}
            onPress={() =>
              onPeople(
                checked ? people.filter((other) => !sameName(other, name)) : [...people, name],
              )
            }
            style={styles.person}
          >
            <Initial name={name} size={42} />
            <View style={{ flex: 1, gap: 1 }}>
              <Text weight={600} size={17}>
                {name}
              </Text>
              <Text size={14} colour={colours.muted}>
                {visits === 0
                  ? "New"
                  : visits === 1
                    ? "1 visit together"
                    : `${visits} visits together`}
              </Text>
            </View>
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
          </Pressable>
        );
      })}
    </Sheet>
  );
}

/** Someone's first letter in a circle. */
export function Initial({ name, size }: { name: string; size: number }) {
  const { colours } = useTheme();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: colours.highlight,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text weight={600} size={size * 0.42} colour={colours.onHighlight} maxFontSizeMultiplier={1}>
        {[...name][0]?.toLocaleUpperCase("en-GB")}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  input: {
    minHeight: 52,
    paddingHorizontal: 16,
    borderRadius: 16,
    fontFamily: "Onest_400Regular",
    fontSize: 17,
  },
  person: { minHeight: 60, flexDirection: "row", alignItems: "center", gap: 14 },
  tick: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
});
