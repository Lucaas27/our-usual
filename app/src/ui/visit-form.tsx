import { CalendarDays, ImageMinus, Plus, Search, Users, X } from "lucide-react-native";
import { type ReactNode, useRef, useState } from "react";
import {
  Image,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { GestureDetector, useNativeGesture } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useDishIdeas } from "../dishes";
import type { WrittenVisit } from "../draft";
import { draftPhotoName, photoUri } from "../photos";
import {
  dayName,
  type Kind,
  type PlaceInfo,
  sameName,
  toPence,
  today,
  toPounds,
  type Visit,
} from "../places";
import { onPicture, useTheme } from "../theme";
import { AboveKeyboard } from "./above-keyboard";
import { Button } from "./button";
import { DaySheet } from "./day-sheet";
import { DishChip } from "./dish-chip";
import { DishSheet, maxDishes } from "./dish-sheet";
import { KindPicture } from "./kind-picture";
import { KindPill } from "./kind-pill";
import { KindSheet } from "./kind-sheet";
import { ListTicks, useListTicks } from "./list-ticks";
import { Initial, PeopleSheet } from "./people-sheet";
import { PhotoProblem, PhotoStrip, useDraftPhotos } from "./photo-picker";
import { PictureButton } from "./rim";
import { ScoreHero } from "./score-hero";
import { Text } from "./text";

/** How many ideas show before opening the sheet with all of them. */
const fewIdeas = 4;

/**
 * Everything typed and picked so far, for a new visit or one being changed. A list is ticked for
 * someone only when they started from that list. `kept` is one that is picked up again.
 */
export function useVisitDraft(
  visit?: Visit,
  { fromList, kept }: { fromList?: string; kept?: WrittenVisit } = {},
) {
  const [score, setScore] = useState(kept?.score ?? visit?.score);
  const [wouldGoBack, setWouldGoBack] = useState(kept?.wouldGoBack ?? visit?.wouldGoBack);
  const [dishes, setDishes] = useState(kept?.dishes ?? visit?.dishes ?? []);
  const paid = visit?.pricePence === undefined ? "" : toPounds(visit.pricePence);
  const [price, setPrice] = useState(kept?.price ?? paid);
  // Left undefined for today, so a visit saved after midnight gets the right day.
  const [visitedOn, setVisitedOn] = useState(kept?.visitedOn ?? visit?.visitedOn);
  const [people, setPeople] = useState(kept?.people ?? visit?.people ?? []);
  const [note, setNote] = useState(kept?.note ?? visit?.note ?? "");
  /** Undefined until the switch is touched, so that a change made on another phone stays. */
  const [shareNote, setShareNote] = useState(kept?.shareNote);
  const savedPhotos = visit?.photos.map(photoUri) ?? [];
  const photos = useDraftPhotos(savedPhotos, kept?.photos);
  const lists = useListTicks(visit?.lists, fromList, kept?.ticked);

  const pricePence = toPence(price);
  const badPrice = price.trim() !== "" && pricePence === undefined;
  return {
    score,
    setScore,
    wouldGoBack,
    setWouldGoBack,
    dishes,
    setDishes,
    price,
    setPrice,
    badPrice,
    visitedOn,
    setVisitedOn,
    people,
    setPeople,
    note,
    setNote,
    noteShared: shareNote ?? visit?.noteShared ?? false,
    setShareNote,
    photos,
    lists,
    /** Whether closing now would lose anything. */
    hasWork:
      score !== visit?.score ||
      wouldGoBack !== visit?.wouldGoBack ||
      !isSameList(dishes, visit?.dishes ?? []) ||
      price !== paid ||
      visitedOn !== visit?.visitedOn ||
      !isSameList(people, visit?.people ?? []) ||
      note.trim() !== (visit?.note ?? "").trim() ||
      (shareNote ?? visit?.noteShared) !== visit?.noteShared ||
      photos.adding ||
      !isSameList(photos.photos, savedPhotos) ||
      lists.isChanged,
    written: {
      score,
      wouldGoBack,
      dishes,
      price,
      // It may be picked up again on another day.
      visitedOn: visitedOn ?? today(),
      people,
      note,
      shareNote,
      ticked: lists.ticked,
      photos: photos.photos.filter((uri) => !savedPhotos.includes(uri)).map(draftPhotoName),
    } satisfies WrittenVisit,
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
      dishes,
      pricePence,
      visitedOn,
      people,
      note,
      // In no list, it is shared with nobody, and must be switched on again for the next one.
      noteShared: lists.ticked.length > 0 ? shareNote : false,
    },
  };
}

const isSameList = (a: string[], b: string[]) =>
  a.length === b.length && a.every((one, index) => one === b[index]);

export type VisitDraft = ReturnType<typeof useVisitDraft>;

export function VisitForm({
  draft,
  place,
  subtitle,
  onKind,
  onChangePlace,
  onClose,
  action,
  onSave,
  failed,
  children,
}: {
  draft: VisitDraft;
  place: PlaceInfo;
  subtitle?: string;
  onKind: (kind: Kind) => void;
  onChangePlace?: () => void;
  onClose: () => void;
  action: string;
  onSave: () => void;
  failed: boolean;
  children?: ReactNode;
}) {
  const [picked, setPicked] = useState(0);
  const [open, setOpen] = useState<"day" | "people" | "kind" | "dishes">();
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
  const ideas = useDishIdeas(place);
  // The first few that aren't on the visit yet.
  const likely =
    draft.dishes.length < maxDishes
      ? [...ideas.mine, ...ideas.others]
          .map(({ name }) => name)
          .filter((name) => !draft.dishes.some((dish) => sameName(dish, name)))
          .slice(0, fewIdeas)
      : [];
  const openSheet = (sheet: "day" | "people" | "kind" | "dishes") => {
    Keyboard.dismiss();
    setOpen(sheet);
  };

  const scroll = useNativeGesture({ disableReanimated: true });
  const form = useRef<ScrollViewInstance>(null);
  const view = useRef({ top: 0, height: 0 });
  /** Brings the box being typed in above the keyboard, and above the save button. */
  const showTyping = () => {
    const box = TextInput.State.currentlyFocusedInput();
    const inside = form.current?.getInnerViewRef();
    if (!box || !inside) return;
    box.measureLayout(inside, (_x, y, _width, height) => {
      const below = y + height + 20 - (view.current.top + view.current.height);
      if (below > 0) form.current?.scrollTo({ y: view.current.top + below });
    });
  };
  const showScore = () => {
    Keyboard.dismiss();
    form.current?.scrollTo({ y: 0 });
  };

  return (
    <AboveKeyboard>
      <GestureDetector gesture={scroll}>
        <ScrollView
          ref={form}
          onScroll={({ nativeEvent }) => {
            view.current.top = nativeEvent.contentOffset.y;
          }}
          scrollEventThrottle={16}
          // The keyboard has just made it shorter, or taller again.
          onLayout={({ nativeEvent }) => {
            view.current.height = nativeEvent.layout.height;
            showTyping();
          }}
          contentInsetAdjustmentBehavior="never"
          keyboardDismissMode="interactive"
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: 20 }}
        >
          <ScoreHero
            height={top + 226}
            scroll={scroll}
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
                <KindPicture kind={place.kind} top={-12} scale={0.86} />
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
                <View style={{ marginVertical: 4 }}>
                  <KindPill kind={place.kind} onPress={() => openSheet("kind")} />
                </View>
                <View style={styles.where}>
                  {subtitle ? (
                    <Text
                      size={15}
                      colour={onPicture.ink}
                      numberOfLines={2}
                      style={{ flexShrink: 1 }}
                    >
                      {subtitle}
                    </Text>
                  ) : null}
                  {onChangePlace ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Change place"
                      hitSlop={{ top: 12, bottom: 12, left: 12, right: 24 }}
                      onPress={onChangePlace}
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
                <DishChip
                  // Two of the same dish are fine, and nothing else tells them apart.
                  key={`${index} ${dish}`}
                  name={dish}
                  isPicked
                  onPress={() =>
                    draft.setDishes(draft.dishes.filter((_, other) => other !== index))
                  }
                />
              ))}
              {likely.map((name) => (
                <DishChip
                  key={name}
                  name={name}
                  isPicked={false}
                  onPress={() => draft.setDishes([...draft.dishes, name])}
                />
              ))}
              {draft.dishes.length < maxDishes ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Add a dish"
                  onPress={() => openSheet("dishes")}
                  style={[styles.add, { borderColor: colours.muted }]}
                >
                  {likely.length > 0 ? (
                    <Search size={17} color={colours.accent} strokeWidth={2.5} />
                  ) : (
                    <Plus size={18} color={colours.accent} strokeWidth={2.5} />
                  )}
                  <Text weight={600} colour={colours.accent}>
                    {likely.length > 0 ? "More" : "Add a dish"}
                  </Text>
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
                  // Return starts a new line here, so this is what closes the keyboard.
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
                onFocus={() => {
                  setWriting(true);
                  showTyping();
                }}
                onContentSizeChange={showTyping}
                onBlur={() => setWriting(false)}
                multiline
                maxLength={1000}
                {...typed}
                style={[styles.writing, { color: colours.ink }]}
              />
            </View>
            <ListTicks
              of="visit"
              {...draft.lists}
              note={
                draft.note.trim() === ""
                  ? undefined
                  : { isShared: draft.noteShared, onShare: draft.setShareNote }
              }
            />
            {children}
          </View>
        </ScrollView>
      </GestureDetector>
      <View style={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 8 }}>
        {failed ? (
          <Text accessibilityRole="alert" style={{ marginBottom: 10 }}>
            That didn’t save. Everything you typed is still here, so try again.
          </Text>
        ) : null}
        <Button
          label={draft.missing ?? action}
          tone={draft.missing ? "card" : "accent"}
          disabled={draft.missing !== undefined && draft.score !== undefined}
          onPress={draft.score === undefined ? showScore : onSave}
          style={{ borderRadius: 18 }}
        />
      </View>
      {open === "day" ? (
        <DaySheet day={day} onDay={draft.setVisitedOn} onClose={() => setOpen(undefined)} />
      ) : null}
      {open === "dishes" ? (
        <DishSheet
          dishes={draft.dishes}
          onDishes={draft.setDishes}
          // A price that is already there is what was really paid.
          onTotal={(pence) => {
            if (draft.price.trim() === "") draft.setPrice(toPounds(pence));
          }}
          ideas={ideas}
          onClose={() => setOpen(undefined)}
        />
      ) : null}
      {open === "people" ? (
        <PeopleSheet
          people={people}
          onPeople={draft.setPeople}
          onClose={() => setOpen(undefined)}
        />
      ) : null}
      {open === "kind" ? (
        <KindSheet kind={place.kind} onKind={onKind} onClose={() => setOpen(undefined)} />
      ) : null}
    </AboveKeyboard>
  );
}

const Question = ({ children }: { children: string }) => (
  <Text accessibilityRole="header" weight={600} size={17} style={{ flexShrink: 1 }}>
    {children}
  </Text>
);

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
  title: {
    flex: 1,
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 12,
    paddingHorizontal: 20,
    paddingBottom: 10,
  },
  where: { flexDirection: "row", alignItems: "center", gap: 8 },
  between: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  price: { minWidth: 100, minHeight: 44, textAlign: "right", fontSize: 17 },
  dishes: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  add: {
    minHeight: 44,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 15,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1.5,
    borderStyle: "dashed",
  },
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
