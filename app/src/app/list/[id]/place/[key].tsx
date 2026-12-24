import { useLocalSearchParams, useRouter } from "expo-router";
import { ChevronLeft, Plus } from "lucide-react-native";
import { type ComponentRef, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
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
  findPlace,
  type Group,
  groupPlaces,
  nameOf,
  rounded,
  type SharedPlace,
  shotsOf,
} from "../../../../list-places";
import { readListContent, type SharedEntry } from "../../../../lists";
import { dateName } from "../../../../places";
import { onPicture, useTheme } from "../../../../theme";
import { Button } from "../../../../ui/button";
import { CommentBox } from "../../../../ui/comment-box";
import { KindPicture } from "../../../../ui/kind-picture";
import { ListNotice } from "../../../../ui/list-notice";
import { MemberFace } from "../../../../ui/member-face";
import {
  PictureButton,
  PictureTitle,
  RimWithSeat,
  StatusBarOverPicture,
  usePastPicture,
} from "../../../../ui/rim";
import {
  MyCup,
  myScoreLabel,
  OtherCup,
  otherScoreLabel,
  pairWidth,
} from "../../../../ui/score-pair";
import { useSharedList } from "../../../../ui/shared-list";
import { PhotoViewer } from "../../../../ui/photo-viewer";
import { SharedPhoto, type Shot } from "../../../../ui/shared-photo";
import { beenTooLink } from "../../../../ui/shared-place-row";
import { SharedReview } from "../../../../ui/shared-review";
import { Text } from "../../../../ui/text";
import { WantMark } from "../../../../ui/want-mark";

const cup = 68;

/** A place in a shared list: everyone's scores, their visits, and what was said about them. */
export default function SharedPlaceScreen() {
  const { id, key } = useLocalSearchParams<{ id: string; key: string }>();
  const { content, places, group, problem, isGone, refresh } = useSharedList(id);
  const [isLeaving, setIsLeaving] = useState(false);
  const { colours } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const place = findPlace(places, key);

  // A link can open this screen with nothing behind it, so Back needs somewhere to go.
  const goBack = () =>
    router.canGoBack() ? router.back() : router.replace({ pathname: "/list/[id]", params: { id } });
  // The list itself says that it's gone.
  useEffect(() => {
    if (isGone) router.dismissTo({ pathname: "/list/[id]", params: { id } });
  }, [isGone, router, id]);

  const afterTakingOut = () => {
    if (findPlace(groupPlaces(readListContent(id)?.entries ?? []), key)) return;
    setIsLeaving(true);
    goBack();
  };

  return (
    <View style={{ flex: 1, backgroundColor: colours.background }}>
      {place ? (
        <Details
          group={group}
          place={place}
          problem={problem}
          onRetry={() => void refresh()}
          onTakenOut={afterTakingOut}
        />
      ) : isLeaving || isGone ? null : (
        <View style={[styles.missing, { paddingTop: insets.top + 64 }]}>
          {content ? (
            <Text accessibilityRole="header" weight={700} size={24} style={{ padding: 20 }}>
              This place isn’t in the list any more
            </Text>
          ) : problem ? (
            <ListNotice problem={problem} onRetry={() => void refresh()} />
          ) : (
            <ActivityIndicator accessibilityLabel="Opening the place" color={colours.muted} />
          )}
        </View>
      )}
      <View style={{ position: "absolute", left: 16, top: insets.top + 4 }}>
        <PictureButton label="Back" onPress={goBack}>
          <ChevronLeft size={22} color={onPicture.ink} />
        </PictureButton>
      </View>
    </View>
  );
}

function Details({
  group,
  place,
  problem,
  onRetry,
  onTakenOut,
}: {
  group: Group;
  place: SharedPlace;
  problem?: string;
  onRetry: () => void;
  onTakenOut: () => void;
}) {
  const { colours } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const height = insets.top + 250;
  const { isPast, onScroll } = usePastPicture(height);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const list = useRef<FlatList<SharedEntry>>(null);
  // Which visit the words at the bottom are about, once someone has chosen or begun to type.
  const [chosen, setChosen] = useState<string>();
  const entries = entriesOf(place);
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
            onComment={() => {
              setChosen(entryKey(item));
              input.current?.focus();
            }}
            onTakenOut={onTakenOut}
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
              seatWidth={other ? pairWidth(cup) : undefined}
              seat={
                hasVisits ? (
                  <View style={{ flexDirection: "row", gap: 2 }}>
                    <MyCup
                      group={group}
                      score={mine}
                      size={cup}
                      onAdd={addVisit}
                      addLabel="Add your score"
                    />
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
            <Button
              label={addLabel}
              icon={Plus}
              height={48}
              onPress={addVisit}
              style={{ alignSelf: "center", marginBottom: 22 }}
            />
            {/* With an average, this says who gave what. */}
            {other && "people" in other ? <Everyone group={group} place={place} /> : null}
          </>
        }
      />
      <CommentBox
        ref={input}
        listId={group.listId}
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
  missing: { flex: 1 },
  everyone: {
    flexGrow: 1,
    justifyContent: "space-around",
    gap: 8,
    paddingHorizontal: 20,
    paddingBottom: 22,
  },
  person: { minWidth: 58, maxWidth: 96, alignItems: "center", gap: 3 },
});
