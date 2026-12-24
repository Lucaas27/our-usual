import { Plus, X } from "lucide-react-native";
import { type ReactNode, useDeferredValue, useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import type { DishIdeas } from "../dishes";
import { sameName } from "../places";
import { useTheme } from "../theme";
import { Button } from "./button";
import { Sheet } from "./sheet";
import { Text } from "./text";

export const maxDishes = 20;

/** Pick what you had from what you or others had there before, or type it. */
export function DishSheet({
  dishes,
  onDishes,
  ideas: { mine, others },
  onClose,
}: {
  dishes: string[];
  onDishes: (dishes: string[]) => void;
  ideas: DishIdeas;
  onClose: () => void;
}) {
  const { colours, isDark } = useTheme();
  const [text, setText] = useState("");
  // Typing goes ahead of the results, so no letter is lost.
  const looked = useDeferredValue(text).trim();
  const isFull = dishes.length >= maxDishes;
  const isIdea = (name: string) => [...mine, ...others].some((idea) => sameName(idea.name, name));
  const wanted = looked.toLocaleLowerCase("en-GB");
  const matching = <T extends { name: string }>(some: T[]) =>
    some.filter(({ name }) => name.toLocaleLowerCase("en-GB").includes(wanted));
  const typed = dishes.flatMap((name, index) => (isIdea(name) ? [] : [{ name, index }]));

  const add = (name = text) => {
    setText("");
    if (name.trim() && !isFull) onDishes([...dishes, name.trim()]);
  };
  const removeAt = (index: number) => onDishes(dishes.filter((_, other) => other !== index));
  const pick = (name: string) => {
    const index = dishes.findIndex((dish) => sameName(dish, name));
    if (index >= 0) removeAt(index);
    else add(name);
  };
  const idea = (name: string, about?: string) => {
    const isPicked = dishes.some((dish) => sameName(dish, name));
    return (
      <DishChip
        key={name}
        name={name}
        about={about}
        isPicked={isPicked}
        disabled={isFull && !isPicked}
        onPress={() => pick(name)}
      />
    );
  };
  const finish = () => {
    add();
    onClose();
  };
  const [myIdeas, otherIdeas] = [matching(mine), matching(others)];

  return (
    <Sheet
      title="What did you have?"
      onClose={finish}
      footer={<Button label="Done" onPress={finish} style={{ borderRadius: 18 }} />}
    >
      <TextInput
        // With nothing to pick from, typing is the only way.
        autoFocus={mine.length + others.length === 0}
        accessibilityLabel="Dish"
        placeholder={mine.length + others.length > 0 ? "Find or type a dish" : "Type a dish"}
        placeholderTextColor={colours.muted}
        selectionColor={colours.accent}
        keyboardAppearance={isDark ? "dark" : "light"}
        maxFontSizeMultiplier={1.6}
        value={text}
        onChangeText={setText}
        editable={!isFull}
        // Quick typing can reach here before the last letter reaches `text`.
        onSubmitEditing={({ nativeEvent }) => add(nativeEvent.text)}
        submitBehavior="submit"
        returnKeyType="done"
        autoCapitalize="sentences"
        maxLength={100}
        style={[styles.input, { backgroundColor: colours.card, color: colours.ink }]}
      />
      {wanted && !isIdea(looked) ? (
        <Pressable accessibilityRole="button" onPress={() => add()} style={styles.add}>
          <Plus size={18} color={colours.accent} strokeWidth={2.5} />
          <Text weight={600} colour={colours.accent} style={{ flexShrink: 1 }}>
            Add “{looked}”
          </Text>
        </Pressable>
      ) : null}
      {typed.length > 0 ? (
        <Group title="Added by you">
          {typed.map(({ name, index }) => (
            <DishChip
              // Two of the same dish are fine, and nothing else tells them apart.
              key={`${index} ${name}`}
              name={name}
              isPicked
              onPress={() => removeAt(index)}
            />
          ))}
        </Group>
      ) : null}
      {myIdeas.length > 0 ? (
        <Group title="You’ve had here">
          {myIdeas.map(({ name, times }) => idea(name, times > 1 ? `${times} times` : undefined))}
        </Group>
      ) : null}
      {otherIdeas.length > 0 ? (
        <Group title="From your lists and public lists">
          {otherIdeas.map(({ name, people }) =>
            idea(name, people > 1 ? `${people} people` : undefined),
          )}
        </Group>
      ) : null}
      {isFull ? <Text colour={colours.muted}>That’s the most a visit can have.</Text> : null}
    </Sheet>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: 11, marginTop: 10 }}>
      <Text accessibilityRole="header" weight={600} size={17}>
        {title}
      </Text>
      <View style={styles.chips}>{children}</View>
    </View>
  );
}

/** A dish to tap. One that was picked is in colour, and a tap takes it off again. */
export function DishChip({
  name,
  about,
  isPicked,
  disabled = false,
  onPress,
}: {
  name: string;
  /** How often you had it, or how many others did. */
  about?: string;
  isPicked: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const { colours } = useTheme();
  const Icon = isPicked ? X : Plus;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${isPicked ? "Remove" : "Add"} ${[name, about].filter(Boolean).join(", ")}`}
      accessibilityState={{ selected: isPicked, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.chip,
        { backgroundColor: isPicked ? colours.accent : colours.card, opacity: disabled ? 0.5 : 1 },
      ]}
    >
      {isPicked ? null : <Icon size={16} color={colours.muted} strokeWidth={2.5} />}
      <Text
        weight={isPicked ? 600 : 500}
        colour={isPicked ? colours.onAccent : colours.ink}
        style={{ flexShrink: 1 }}
      >
        {name}
      </Text>
      {about ? (
        <Text size={14} colour={isPicked ? colours.onAccent : colours.muted}>
          {about}
        </Text>
      ) : null}
      {isPicked ? <Icon size={15} color={colours.onAccent} strokeWidth={2.5} /> : null}
    </Pressable>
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
  add: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 9 },
  chip: {
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 15,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
});
