import { useRouter } from "expo-router";
import { Plus } from "lucide-react-native";
import { type ComponentRef, useEffect, useRef, useState } from "react";
import {
  FlatList,
  KeyboardAvoidingView,
  ScrollView,
  StyleSheet,
  type TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  cupsOf,
  entriesOf,
  entryKey,
  type Group,
  nameOf,
  rounded,
  type SharedPlace,
  shotsOf,
} from "../list-places";
import type { SharedEntry } from "../lists";
import { dateName } from "../places";
import { useTheme } from "../theme";
import { Button } from "./button";
import { CommentBox } from "./comment-box";
import { Interested } from "./interested";
import { KindPicture } from "./kind-picture";
import { ListNotice } from "./list-notice";
import { MemberFace } from "./member-face";
import { PhotoViewer } from "./photo-viewer";
import { PictureTitle, RimWithSeat, StatusBarOverPicture, usePastPicture } from "./rim";
import { MyCup, myScoreLabel, OtherCup, otherScoreLabel, pairWidth } from "./score-pair";
import { SharedPhoto, type Shot } from "./shared-photo";
import { beenTooLink } from "./shared-place-row";
import { SharedReview } from "./shared-review";
import { Text } from "./text";
import { WantMark } from "./want-mark";
import { WantToTry } from "./want-to-try";

const cup = 68;

/**
 * A place in a list: its scores, its visits, and what was said about them. In a public list that this
 * person isn't in, they can join the talk but not add a visit.
 */
export function SharedPlaceDetails({
  group,
  place,
  problem,
  onRetry,
  onTakenOut,
  startsOpen = false,
  startsAt,
}: {
  group: Group;
  place: SharedPlace;
  problem?: string;
  onRetry: () => void;
  onTakenOut?: () => void;
  /** Whether the comments show at once, for someone who came for them. */
  startsOpen?: boolean;
  /** The visit that a notification is about, by `entryKey`. It opens there, ready to answer. */
  startsAt?: string;
}) {
  const { colours } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const height = insets.top + 250;
  const { isPast, onScroll } = usePastPicture(height);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const list = useRef<FlatList<SharedEntry>>(null);
  // Which visit the words at the bottom are about, once someone has chosen or begun to type.
  const entries = entriesOf(place);
  const startIndex = entries.findIndex((entry) => entryKey(entry) === startsAt);
  const [chosen, setChosen] = useState(startIndex < 0 ? undefined : startsAt);
  // Whose comments are showing.
  const [open, setOpen] = useState(() =>
    startsOpen ? entries.map(entryKey) : startIndex < 0 ? [] : [entryKey(entries[startIndex]!)],
  );
  const [start] = useState(startIndex);
  useEffect(() => {
    if (start < 0) return;
    // Once the visits have been given their room.
    const timer = setTimeout(
      () => list.current?.scrollToIndex({ index: start, viewPosition: 1 }),
      400,
    );
    return () => clearTimeout(timer);
  }, [start]);
  const usual = entries.find(({ personId }) => personId !== group.me) ?? entries[0]!;
  const target = chosen ? entries.find((entry) => entryKey(entry) === chosen) : usual;
  const { mine, other } = cupsOf(place, group.me);
  const hasVisits = place.visits.length > 0;
  const shots = shotsOf(place);
  const [opened, setOpened] = useState<Shot>();
  const captionOf = (shot: Shot) => {
    const visit = entries.find(({ id, personId }) => id === shot.id && personId === shot.personId);
    const day = visit?.visit && dateName(visit.visit.visitedOn);
    return [nameOf(group, shot.personId), day].filter(Boolean).join(", ");
  };
  const addVisit = () => router.push(beenTooLink(group, place));
  // What was just said would otherwise be hidden below, as if nothing had happened.
  const showWhatWasSaid = () => {
    const index = target ? entries.indexOf(target) : -1;
    if (target) setOpen((now) => [...now, entryKey(target)]);
    setChosen(undefined);
    // Once the new words have been given their room.
    if (index >= 0) setTimeout(() => list.current?.scrollToIndex({ index, viewPosition: 1 }), 150);
  };
  const addLabel = mine !== undefined ? "Log a visit" : hasVisits ? "I’ve been too" : "I’ve been";
  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
      <StatusBarOverPicture isPast={isPast} />
      <FlatList
        ref={list}
        data={entries}
        // One too far away to have been measured. Its words are there when they scroll.
        onScrollToIndexFailed={() => undefined}
        keyExtractor={entryKey}
        renderItem={({ item }) => (
          <SharedReview
            group={group}
            entry={item}
            isOpen={open.includes(entryKey(item))}
            onToggle={() => {
              const key = entryKey(item);
              setOpen((now) =>
                now.includes(key) ? now.filter((one) => one !== key) : [...now, key],
              );
            }}
            onComment={() => {
              setChosen(entryKey(item));
              input.current?.focus();
            }}
            onTakenOut={() => onTakenOut?.()}
          />
        )}
        contentInsetAdjustmentBehavior="never"
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        onScroll={onScroll}
        contentContainerStyle={{ paddingBottom: 24 }}
        ListHeaderComponent={
          <>
            <RimWithSeat
              height={height}
              picture={
                <SharedPhoto
                  group={group}
                  shots={shots}
                  fallback={
                    <KindPicture kind={place.place.kind} top={insets.top - 42} scale={1.1} />
                  }
                  label={`Photos of ${place.place.name}`}
                  onPress={setOpened}
                  style={{ flex: 1 }}
                />
              }
              shaded={shots.length > 0}
              colour={hasVisits ? colours.accent : colours.highlight}
              seatWidth={other && !group.isPublic ? pairWidth(cup) : undefined}
              seat={
                hasVisits ? (
                  <View style={{ flexDirection: "row", gap: 2 }}>
                    {group.isPublic ? null : (
                      <MyCup
                        group={group}
                        score={mine}
                        size={cup}
                        onAdd={addVisit}
                        addLabel="Add your score"
                      />
                    )}
                    {other ? <OtherCup group={group} other={other} size={cup} /> : null}
                  </View>
                ) : (
                  <WantMark size={84} />
                )
              }
            >
              <PictureTitle
                title={place.place.name}
                text={place.place.address}
                kind={place.place.kind}
              />
            </RimWithSeat>
            <View style={{ height: 16 }} />
            {problem ? <ListNotice problem={problem} asOf={group.asOf} onRetry={onRetry} /> : null}
            {group.isPublic ? (
              <View style={{ alignItems: "center", marginBottom: 14 }}>
                <WantToTry place={place.place} />
              </View>
            ) : (
              <>
                {group.isTogether && !hasVisits ? <Interested group={group} place={place} /> : null}
                <Button
                  label={addLabel}
                  icon={Plus}
                  height={48}
                  onPress={addVisit}
                  style={{ alignSelf: "center", marginBottom: 22 }}
                />
              </>
            )}
            {/* With an average, this says who gave what. */}
            {other && "people" in other ? <Everyone group={group} place={place} /> : null}
          </>
        }
      />
      <CommentBox
        ref={input}
        group={group}
        target={target}
        name={target && nameOf(group, target.personId)}
        isMine={target?.personId === group.me}
        // With several, the name alone wouldn't say which.
        showsWhich={entries.length > 1}
        onStart={() => setChosen((now) => now ?? entryKey(usual))}
        onSent={showWhatWasSaid}
      />
      {opened ? (
        <PhotoViewer
          group={group}
          shots={shots}
          first={opened}
          title={place.place.name}
          captionOf={captionOf}
          onClose={() => setOpened(undefined)}
        />
      ) : null}
    </KeyboardAvoidingView>
  );
}

/** Everyone who has been and their own score: you first, then the highest. */
function Everyone({ group, place }: { group: Group; place: SharedPlace }) {
  const { me } = group;
  const scores = [
    ...place.scores.filter(({ personId }) => personId === me),
    ...place.scores.filter(({ personId }) => personId !== me),
  ].map((one) => ({ ...one, score: rounded(one.score) }));
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.everyone}
    >
      {scores.map((one) => (
        <View
          key={one.personId}
          accessible
          accessibilityLabel={
            one.personId === me ? myScoreLabel(one.score) : otherScoreLabel(group, one)
          }
          style={styles.person}
        >
          <MemberFace group={group} personId={one.personId} size={44} />
          <Text size={14} numberOfLines={1} maxFontSizeMultiplier={1.3}>
            {nameOf(group, one.personId)}
          </Text>
          <Text weight={600} size={18} maxFontSizeMultiplier={1.3}>
            {one.score}
          </Text>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  everyone: {
    flexGrow: 1,
    justifyContent: "space-around",
    gap: 8,
    paddingHorizontal: 20,
    paddingBottom: 22,
  },
  person: { minWidth: 58, maxWidth: 96, alignItems: "center", gap: 3 },
});
