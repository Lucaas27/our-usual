import { Plus } from "lucide-react-native";
import { type ReactNode, useDeferredValue, useState } from "react";
import { Keyboard, Pressable, StyleSheet, TextInput, View } from "react-native";
import { ratingOf } from "../dish-ratings";
import type { DishIdeas } from "../dishes";
import { sameName } from "../names";
import { useTheme } from "../theme";
import { Button } from "./button";
import { AddedDish, DishChip } from "./dish-chip";
import { AskAboutDish, type Asked, type DraftDishes, maxDishes } from "./draft-dishes";
import { ScanMenu } from "./menu-scanner";
import { Sheet } from "./sheet";
import { Text } from "./text";

/** Pick what you had from what you or others had there before, or type it. */
export function DishSheet({
  dishes,
  onTotal,
  ideas: { mine, others },
  onClose,
}: {
  dishes: DraftDishes;
  /** What the dishes picked on a menu cost together. */
  onTotal: (pence: number) => void;
  ideas: DishIdeas;
  onClose: () => void;
}) {
  const { colours, isDark } = useTheme();
  const [text, setText] = useState("");
  // Typing goes ahead of the results, so no letter is lost.
  const looked = useDeferredValue(text).trim();
  /** `isLast` when Done was tapped, so that an answer closes this too. */
  const [asked, setAsked] = useState<Asked & { isLast?: boolean }>();
  const { names, isFull } = dishes;
  const isIdea = (name: string) => [...mine, ...others].some((idea) => sameName(idea.name, name));
  const wanted = looked.toLocaleLowerCase("en-GB");
  const matching = <T extends { name: string }>(some: T[]) =>
    some.filter(({ name }) => name.toLocaleLowerCase("en-GB").includes(wanted));
  const typed = names.flatMap((name, index) => (isIdea(name) ? [] : [{ name, index }]));

  const ask = (one: Asked & { isLast?: boolean }) => {
    // It would cover the answers.
    Keyboard.dismiss();
    setAsked(one);
  };
  /** Nothing is added until there is an answer. What was typed stays until then. */
  const add = (name = text, isLast = false) => {
    if (name.trim() && !isFull) ask({ name: name.trim(), isNew: true, isLast });
    else if (isLast) onClose();
    else setText("");
  };
  const added = (name: string, index: number, about?: string) => (
    <AddedDish
      // Two of the same dish are fine, and nothing else tells them apart.
      key={`${index} ${name}`}
      name={name}
      about={about}
      rating={ratingOf(dishes.ratings, name)}
      onRate={() => ask({ name, isNew: false })}
      onRemove={() => dishes.removeAt(index)}
    />
  );
  const idea = (name: string, about?: string) => {
    const index = names.findIndex((dish) => sameName(dish, name));
    if (index >= 0) return added(names[index]!, index, about);
    return (
      <DishChip
        key={name}
        name={name}
        about={about}
        isPicked={false}
        disabled={isFull}
        onPress={() => add(name)}
      />
    );
  };
  const finish = () => add(text, true);
  const [myIdeas, otherIdeas] = [matching(mine), matching(others)];

  return (
    <Sheet
      title="What did you have?"
      onClose={finish}
      // There is no time to ask, and what was typed must not be lost.
      onLeave={() => {
        if (text.trim() && !isFull) dishes.add(text.trim());
        onClose();
      }}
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
        maxFontSizeMultiplier={2}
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
        <Group title="Added by you">{typed.map(({ name, index }) => added(name, index))}</Group>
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
      {wanted || isFull ? null : (
        <ScanMenu
          room={maxDishes - names.length}
          onAdd={(found, total) => {
            dishes.addAll(found.filter((name) => !names.some((dish) => sameName(dish, name))));
            if (total !== undefined) onTotal(total);
            onClose();
          }}
        />
      )}
      {isFull ? <Text colour={colours.muted}>That’s the most a visit can have.</Text> : null}
      {asked ? (
        <AskAboutDish
          asked={asked}
          dishes={dishes}
          onDone={() => {
            setAsked(undefined);
            if (asked.isNew) setText("");
            if (asked.isLast) onClose();
          }}
          onClose={() => setAsked(undefined)}
        />
      ) : null}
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
});
