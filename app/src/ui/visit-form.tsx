import { CalendarDays, ImageMinus, Plus, Users, X } from "lucide-react-native";
import { type ReactNode, useState } from "react";
import {
  Image,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle } from "react-native-svg";
import { photoUri } from "../photos";
import { dayName, type PlaceInfo, toPence, today, toPounds, type Visit } from "../places";
import { onPicture, useTheme } from "../theme";
import { Button } from "./button";
import { DaySheet } from "./day-sheet";
import { Initial, PeopleSheet } from "./people-sheet";
import { PhotoProblem, PhotoStrip, useDraftPhotos } from "./photo-picker";
import { ScoreHero } from "./score-hero";
import { Text } from "./text";

const maxDishes = 20;

/** Everything typed and picked so far, for a new visit or one being changed. */
export function useVisitDraft(visit?: Visit) {
  const [score, setScore] = useState(visit?.score);
  const [wouldGoBack, setWouldGoBack] = useState(visit?.wouldGoBack);
  const [dishes, setDishes] = useState(visit?.dishes ?? []);
  /** A dish still being typed. Undefined while its box is closed. */
  const [typing, setTyping] = useState<string>();
  const [price, setPrice] = useState(
    visit?.pricePence === undefined ? "" : toPounds(visit.pricePence),
  );
  // Left undefined for today, so a visit saved after midnight gets the right day.
  const [visitedOn, setVisitedOn] = useState(visit?.visitedOn);
  const [people, setPeople] = useState(visit?.people ?? []);
  const [note, setNote] = useState(visit?.note ?? "");
  const photos = useDraftPhotos(visit?.photos.map(photoUri));

  const pricePence = toPence(price);
  const badPrice = price.trim() !== "" && pricePence === undefined;
  const last = typing?.trim();
  return {
    score,
    setScore,
    wouldGoBack,
    setWouldGoBack,
    dishes,
    setDishes,
    typing,
    setTyping,
    price,
    setPrice,
    badPrice,
    visitedOn,
    setVisitedOn,
    people,
    setPeople,
    note,
    setNote,
    photos,
    /** What to do before this can be saved. */
    missing:
      score === undefined
        ? "Pick a score to save"
        : badPrice
          ? "Check the price to save"
          : photos.adding
            ? "Adding photos…"
            : undefined,
    details: {
      wouldGoBack,
      // Someone can tap Save without closing the box first.
      dishes: last ? [...dishes, last] : dishes,
      pricePence,
      visitedOn,
      people,
      note,
    },
  };
}

export type VisitDraft = ReturnType<typeof useVisitDraft>;

export function VisitForm({
  draft,
  place,
  subtitle,
  onChangePlace,
  onClose,
  action,
  onSave,
  failed,
  children,
}: {
  draft: VisitDraft;
  place: PlaceInfo;
  subtitle: string;
  onChangePlace?: () => void;
  onClose: () => void;
  action: string;
  onSave: () => void;
  failed: boolean;
  children?: ReactNode;
}) {
  const [picked, setPicked] = useState(0);
  const [open, setOpen] = useState<"day" | "people">();
  const [writing, setWriting] = useState(false);
  const { colours, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const { photos, people } = draft;
  const shown = Math.min(picked, photos.photos.length - 1);
  const uri = photos.photos[shown];
  const day = draft.visitedOn ?? today();
  // On iPhone the screen is a card that already starts below the status bar.
  const top = Platform.OS === "ios" ? 16 : insets.top + 12;
  const typed = {
    placeholderTextColor: colours.muted,
    selectionColor: colours.accent,
    keyboardAppearance: isDark ? ("dark" as const) : ("light" as const),
    maxFontSizeMultiplier: 1.6,
  };
  const addDish = (name: string | undefined, another: boolean) => {
    const dish = name?.trim();
    if (dish) draft.setDishes([...draft.dishes, dish]);
    draft.setTyping(dish && another && draft.dishes.length + 1 < maxDishes ? "" : undefined);
  };
  const openSheet = (sheet: "day" | "people") => {
    Keyboard.dismiss();
    setOpen(sheet);
  };

  return (
    <View style={{ flex: 1, backgroundColor: colours.background }}>
      <ScrollView
        automaticallyAdjustKeyboardInsets
        contentInsetAdjustmentBehavior="never"
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: 20 }}
      >
        <ScoreHero
          height={top + 196}
          shaded={uri !== undefined}
          score={draft.score}
          onScore={draft.setScore}
          picture={
            uri ? (
              <Image
                source={{ uri }}
                resizeMode="cover"
                style={{ width: "100%", height: "100%" }}
              />
            ) : (
              <Saucers />
            )
          }
        >
          <View style={[styles.top, { paddingTop: top }]}>
            <PictureButton label="Close" onPress={onClose}>
              <X size={22} color={onPicture.ink} />
            </PictureButton>
            {uri ? (
              <PictureButton
                label={`Remove photo ${shown + 1}`}
                onPress={() => {
                  photos.remove(uri);
                  setPicked(Math.max(0, shown - 1));
                }}
              >
                <ImageMinus size={20} color={onPicture.ink} />
              </PictureButton>
            ) : null}
          </View>
          <View style={styles.title}>
            <View style={{ flex: 1, gap: 4 }}>
              <Text
                accessibilityRole="header"
                weight={600}
                size={28}
                colour={onPicture.ink}
                numberOfLines={2}
              >
                {place.name}
              </Text>
              <Text size={15} colour={onPicture.ink} numberOfLines={2}>
                {subtitle}
              </Text>
              {onChangePlace ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Change place"
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 24 }}
                  onPress={onChangePlace}
                  style={{ alignSelf: "flex-start" }}
                >
                  <Text
                    size={15}
                    weight={600}
                    colour={onPicture.ink}
                    style={{ textDecorationLine: "underline" }}
                  >
                    Change
                  </Text>
                </Pressable>
              ) : null}
            </View>
            <PhotoStrip {...photos} shown={shown} onShow={setPicked} />
          </View>
        </ScoreHero>

        <View style={{ paddingHorizontal: 20, gap: 10 }}>
          <PhotoProblem {...photos} />
          <View style={styles.between}>
            <Question>What I had</Question>
            <TextInput
              accessibilityLabel="Price"
              accessibilityHint={draft.badPrice ? "Use a price like 12.50" : undefined}
              placeholder="£ Price"
              value={draft.price}
              onChangeText={draft.setPrice}
              keyboardType="decimal-pad"
              returnKeyType="done"
              maxLength={9}
              {...typed}
              style={[
                styles.price,
                {
                  color: draft.badPrice ? colours.danger : colours.ink,
                  fontFamily: "Onest_500Medium",
                },
              ]}
            />
          </View>
          <View style={styles.dishes}>
            {draft.dishes.map((dish, index) => (
              <Pressable
                // Two of the same dish are fine, and nothing else tells them apart.
                key={`${index} ${dish}`}
                accessibilityRole="button"
                accessibilityLabel={`Remove ${dish}`}
                onPress={() => draft.setDishes(draft.dishes.filter((_, other) => other !== index))}
                style={[styles.dish, { backgroundColor: colours.card }]}
              >
                <Text weight={500} style={{ flexShrink: 1 }}>
                  {dish}
                </Text>
                <X size={15} color={colours.muted} />
              </Pressable>
            ))}
            {draft.typing !== undefined ? (
              <TextInput
                autoFocus
                accessibilityLabel="Dish"
                placeholder="Type a dish"
                value={draft.typing}
                onChangeText={draft.setTyping}
                // Quick typing can reach here before the last letter reaches the draft.
                onSubmitEditing={({ nativeEvent }) => addDish(nativeEvent.text, true)}
                onBlur={() => addDish(draft.typing, false)}
                submitBehavior="submit"
                returnKeyType="done"
                autoCapitalize="sentences"
                maxLength={100}
                {...typed}
                style={[
                  styles.dish,
                  styles.typing,
                  { color: colours.ink, borderColor: colours.accent },
                ]}
              />
            ) : draft.dishes.length < maxDishes ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Add a dish"
                onPress={() => draft.setTyping("")}
                style={[styles.dish, styles.add, { borderColor: colours.muted }]}
              >
                <Plus size={18} color={colours.accent} strokeWidth={2.5} />
                {draft.dishes.length === 0 ? (
                  <Text weight={600} colour={colours.accent}>
                    Add a dish
                  </Text>
                ) : null}
              </Pressable>
            ) : null}
          </View>

          <View style={[styles.between, { marginVertical: 10 }]}>
            <Question>Would I go back?</Question>
            <View style={[styles.choice, { backgroundColor: colours.card }]}>
              {[true, false].map((value) => {
                const selected = draft.wouldGoBack === value;
                return (
                  <Pressable
                    key={String(value)}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    onPress={() => draft.setWouldGoBack(selected ? undefined : value)}
                    style={[
                      styles.option,
                      selected ? { backgroundColor: colours.accent } : undefined,
                    ]}
                  >
                    <Text weight={600} colour={selected ? colours.onAccent : colours.muted}>
                      {value ? "Yes" : "No"}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={{ flexDirection: "row", gap: 10 }}>
            <Tile label="When" value={dayName(day, "short")} onPress={() => openSheet("day")}>
              <CalendarDays size={22} color={colours.muted} />
            </Tile>
            <Tile
              label="With"
              value={
                people.length === 0
                  ? "Add people"
                  : people.length === 1
                    ? people[0]!
                    : `${people.length} people`
              }
              spoken={people.length > 0 ? people.join(", ") : undefined}
              quiet={people.length === 0}
              onPress={() => openSheet("people")}
            >
              {people.length === 0 ? (
                <Users size={22} color={colours.muted} />
              ) : (
                <View style={{ flexDirection: "row", gap: 2 }}>
                  {people.slice(0, 2).map((name) => (
                    <Initial key={name} name={name} size={30} />
                  ))}
                </View>
              )}
            </Tile>
          </View>

          <View style={[styles.note, { backgroundColor: colours.card }]}>
            <View style={styles.between}>
              <Text size={14} colour={colours.muted}>
                Note for future me
              </Text>
              {writing ? (
                // Return starts a new line here, and the keyboard covers the save button.
                <Pressable
                  accessibilityRole="button"
                  hitSlop={16}
                  onPress={() => Keyboard.dismiss()}
                >
                  <Text size={15} weight={600} colour={colours.accent}>
                    Done
                  </Text>
                </Pressable>
              ) : null}
            </View>
            <TextInput
              accessibilityLabel="Note for future me"
              placeholder="What should I remember next time?"
              value={draft.note}
              onChangeText={draft.setNote}
              onFocus={() => setWriting(true)}
              onBlur={() => setWriting(false)}
              multiline
              maxLength={1000}
              {...typed}
              style={[styles.writing, { color: colours.ink }]}
            />
          </View>
          {children}
        </View>
      </ScrollView>
      <View style={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 8 }}>
        {failed ? (
          <Text accessibilityRole="alert" style={{ marginBottom: 10 }}>
            That didn’t save. Everything you typed is still here, so try again.
          </Text>
        ) : null}
        <Button
          label={draft.missing ?? action}
          tone={draft.missing ? "card" : "accent"}
          disabled={draft.missing !== undefined}
          onPress={onSave}
          style={{ borderRadius: 18 }}
        />
      </View>
      {open === "day" ? (
        <DaySheet day={day} onDay={draft.setVisitedOn} onClose={() => setOpen(undefined)} />
      ) : null}
      {open === "people" ? (
        <PeopleSheet
          people={people}
          onPeople={draft.setPeople}
          onClose={() => setOpen(undefined)}
        />
      ) : null}
    </View>
  );
}

const Question = ({ children }: { children: string }) => (
  <Text accessibilityRole="header" weight={600} size={17} style={{ flexShrink: 1 }}>
    {children}
  </Text>
);

/** Stands in for a photo until there is one: a saucer, seen from above. */
function Saucers() {
  const { width } = useWindowDimensions();
  return (
    <View style={{ flex: 1, backgroundColor: onPicture.blue }}>
      <Svg width="100%" height="100%">
        {[1.02, 0.85, 0.66].map((size) => (
          <Circle
            key={size}
            cx={width / 2}
            cy={-width * 0.45}
            r={width * size}
            fill="none"
            stroke={onPicture.ink}
            strokeOpacity={0.2}
            strokeWidth={1.5}
          />
        ))}
      </Svg>
    </View>
  );
}

function PictureButton({
  label,
  onPress,
  children,
}: {
  label: string;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.round, { opacity: pressed ? 0.8 : 1 }]}
    >
      {children}
    </Pressable>
  );
}

function Tile({
  label,
  value,
  spoken = value,
  quiet = false,
  onPress,
  children,
}: {
  label: string;
  value: string;
  spoken?: string;
  quiet?: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  const { colours } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${spoken}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.tile,
        { backgroundColor: colours.card, opacity: pressed ? 0.8 : 1 },
      ]}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text size={14} colour={colours.muted}>
          {label}
        </Text>
        <Text weight={600} numberOfLines={2} colour={quiet ? colours.accent : colours.ink}>
          {value}
        </Text>
      </View>
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 16 },
  round: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: onPicture.button,
  },
  title: {
    flex: 1,
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 12,
    paddingHorizontal: 20,
    paddingBottom: 10,
  },
  between: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  price: { minWidth: 100, minHeight: 44, textAlign: "right", fontSize: 17 },
  dishes: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  dish: {
    minHeight: 44,
    maxWidth: "100%",
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 13,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  add: { borderWidth: 1.5, borderStyle: "dashed" },
  typing: { minWidth: 150, borderWidth: 1.5, fontFamily: "Onest_500Medium", fontSize: 16 },
  choice: { flexDirection: "row", padding: 3, borderRadius: 14 },
  option: {
    minWidth: 68,
    minHeight: 44,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  tile: {
    flex: 1,
    minHeight: 72,
    paddingVertical: 10,
    paddingLeft: 16,
    paddingRight: 12,
    borderRadius: 18,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  note: { borderRadius: 18, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 12, gap: 2 },
  writing: {
    minHeight: 78,
    padding: 0,
    textAlignVertical: "top",
    fontFamily: "Onest_500Medium",
    fontSize: 18,
    lineHeight: 25,
  },
});
