import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { Check, ChevronLeft, Plus } from "lucide-react-native";
import { useCallback, useMemo, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AccountProblem, useProfile } from "../../account";
import {
  arrange,
  type Group,
  groupPlaces,
  nameOf,
  rounded,
  type SharedPlace,
  shotsOf,
} from "../../list-places";
import { type PublicList, readPublicList } from "../../lists";
import {
  capital,
  countOf,
  dateName,
  listed,
  samePlace,
  saveWant,
  usePlaces,
  useWants,
} from "../../places";
import { onPicture, useTheme } from "../../theme";
import { Drawing } from "../../ui/drawing";
import { ListNotice } from "../../ui/list-notice";
import { ListsNeedAccount } from "../../ui/lists-need-account";
import { MemberFace } from "../../ui/member-face";
import { PhotoViewer } from "../../ui/photo-viewer";
import {
  PictureButton,
  PictureTitle,
  RimWithSeat,
  Saucers,
  StatusBarOverPicture,
  usePastPicture,
} from "../../ui/rim";
import { ScoreCup } from "../../ui/score-cup";
import { SharedPhoto, type Shot } from "../../ui/shared-photo";
import { Text } from "../../ui/text";
import { useWork, wordsFor } from "../../ui/work";

/** Someone else's public list. Looking is all there is, apart from saving a place to try. */
export default function PublicListScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colours } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const me = useProfile()?.id;
  const [list, setList] = useState<PublicList>();
  const [problem, setProblem] = useState<string>();
  const [isGone, setIsGone] = useState(false);
  const [opened, setOpened] = useState<{ place: SharedPlace; shot: Shot }>();
  const height = insets.top + 250;
  const { isPast, onScroll } = usePastPicture(height);

  const load = useCallback(async () => {
    try {
      setList(await readPublicList(id));
      setProblem(undefined);
    } catch (error) {
      if (error instanceof AccountProblem && error.reason === "no_list") {
        // What was here is private now, so it goes from the screen too.
        setList(undefined);
        setIsGone(true);
      } else setProblem(wordsFor(error));
    }
  }, [id]);
  useFocusEffect(
    useCallback(() => {
      if (me) void load();
    }, [me, load]),
  );

  const group = useMemo<Group>(
    () => ({
      listId: id,
      me,
      ownerId: list?.ownerId,
      people: list?.people ?? [],
      asOf: list?.asOf,
      isPublic: true,
    }),
    [id, me, list],
  );
  const { been } = useMemo(() => arrange(groupPlaces(list?.entries ?? [])), [list]);
  const cover = been.flatMap(shotsOf);
  const by = list && listed(list.people.map(({ name }) => name));

  return (
    <View style={{ flex: 1, backgroundColor: colours.background }}>
      <StatusBarOverPicture isPast={isPast} />
      <FlatList
        data={been}
        keyExtractor={({ key }) => key}
        renderItem={({ item }) => (
          <PublicPlace
            group={group}
            place={item}
            onPhoto={(shot) => setOpened({ place: item, shot })}
          />
        )}
        contentInsetAdjustmentBehavior="never"
        onScroll={onScroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        ListHeaderComponent={
          <>
            <RimWithSeat
              height={height}
              picture={
                <SharedPhoto
                  group={group}
                  shots={cover}
                  fallback={<Saucers />}
                  style={{ flex: 1 }}
                />
              }
              shaded={cover.length > 0}
              isSeatTapped
              seat={
                list ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${nameOf(group, list.ownerId)}’s profile`}
                    onPress={() =>
                      router.push({ pathname: "/person/[id]", params: { id: list.ownerId } })
                    }
                  >
                    <MemberFace group={group} personId={list.ownerId} size={84} />
                  </Pressable>
                ) : undefined
              }
            >
              <PictureTitle
                title={isGone ? "This list isn’t public any more" : (list?.name ?? "Public list")}
                text={list && `By ${by}, ${countOf(been.length, "place")}`}
              />
            </RimWithSeat>
            <View style={{ height: 24 }} />
            {!me ? (
              <View style={{ marginHorizontal: 20 }}>
                <ListsNeedAccount />
              </View>
            ) : problem ? (
              <ListNotice problem={problem} asOf={list?.asOf} onRetry={() => void load()} />
            ) : isGone ? (
              <Text colour={colours.muted} style={styles.words}>
                It was deleted, or whoever made it keeps it to themselves now.
              </Text>
            ) : !list ? (
              <ActivityIndicator accessibilityLabel="Opening the list" color={colours.muted} />
            ) : been.length === 0 ? (
              <Text colour={colours.muted} style={styles.words}>
                Nothing here yet.
              </Text>
            ) : null}
          </>
        }
      />
      <View style={{ position: "absolute", left: 16, top: insets.top + 4 }}>
        <PictureButton
          label="Back"
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/public"))}
        >
          <ChevronLeft size={22} color={onPicture.ink} />
        </PictureButton>
      </View>
      {opened ? (
        <PhotoViewer
          group={group}
          shots={shotsOf(opened.place)}
          first={opened.shot}
          title={opened.place.place.name}
          captionOf={(shot) => {
            const visit = opened.place.visits.find(
              (one) => one.id === shot.id && one.personId === shot.personId,
            );
            return [nameOf(group, shot.personId), visit && dateName(visit.visit.visitedOn)]
              .filter(Boolean)
              .join(", ");
          }}
          onClose={() => setOpened(undefined)}
        />
      ) : null}
    </View>
  );
}

function PublicPlace({
  group,
  place: { place, visits, scores, ...rest },
  onPhoto,
}: {
  group: Group;
  place: SharedPlace;
  onPhoto: (shot: Shot) => void;
}) {
  const { colours } = useTheme();
  const { busy, problem, run } = useWork();
  const been = usePlaces().some((mine) => samePlace(mine, place));
  const wanted = useWants().some((mine) => samePlace(mine, place));
  const score = rounded(scores.reduce((sum, one) => sum + one.score, 0) / scores.length);
  const several = group.people.length > 1;
  const latest = visits[0]!.visit.visitedOn;
  const dishes = [...new Set(visits.flatMap(({ visit }) => visit.dishes))].slice(0, 4);
  const drawing = <Drawing kind={place.kind} style={styles.picture} />;
  return (
    <View style={styles.place}>
      <View style={styles.head}>
        <SharedPhoto
          group={group}
          shots={shotsOf({ place, visits, scores, ...rest })}
          fallback={drawing}
          label={`Photos of ${place.name}`}
          onPress={onPhoto}
          style={styles.picture}
        />
        <View style={{ flex: 1, gap: 3 }}>
          <Text accessibilityRole="header" weight={600} size={18}>
            {place.name}
          </Text>
          <Text size={15} colour={colours.muted}>
            {place.kind}, {dateName(latest, "short")}
          </Text>
          {place.address ? (
            <Text size={15} colour={colours.muted}>
              {place.address}
            </Text>
          ) : null}
        </View>
        <ScoreCup
          score={score}
          size={46}
          tone="highlight"
          label={
            scores.length > 1
              ? `Average of ${scores.length} people, ${score} out of 10`
              : `${nameOf(group, scores[0]!.personId)}’s score, ${score} out of 10`
          }
        />
      </View>
      {dishes.length > 0 ? <Text size={15}>{capital(dishes.join(", "))}</Text> : null}
      {visits.map(({ id, personId, visit }) =>
        visit.note ? (
          <Text key={`${personId} ${id}`} style={{ lineHeight: 23 }}>
            {several ? `${nameOf(group, personId)}: ` : ""}
            {visit.note}
          </Text>
        ) : null,
      )}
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
    </View>
  );
}

const styles = StyleSheet.create({
  words: { marginHorizontal: 20, lineHeight: 24 },
  place: { gap: 8, paddingHorizontal: 20, paddingBottom: 20 },
  head: { flexDirection: "row", alignItems: "center", gap: 14 },
  picture: { width: 84, height: 84, borderRadius: 20, overflow: "hidden" },
  save: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    alignSelf: "flex-start",
  },
});
