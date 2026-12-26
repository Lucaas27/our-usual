import { useLocalSearchParams, useRouter } from "expo-router";
import { ChevronLeft, Ellipsis, MessageCircle } from "lucide-react-native";
import { useMemo, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  arrange,
  type Group,
  nameOf,
  rounded,
  type SharedPlace,
  shotsOf,
} from "../../../list-places";
import { capital, countOf, dateName, listed } from "../../../places";
import { leaveBehind } from "../../../safety";
import { onPicture, useTheme } from "../../../theme";
import { useChoices } from "../../../ui/dots";
import { Drawing } from "../../../ui/drawing";
import { ListNotice } from "../../../ui/list-notice";
import { ListsNeedAccount } from "../../../ui/lists-need-account";
import { MemberFace } from "../../../ui/member-face";
import { usePublicList } from "../../../ui/public-list";
import { PhotoViewer } from "../../../ui/photo-viewer";
import {
  PictureButton,
  PictureTitle,
  RimWithSeat,
  Saucers,
  StatusBarOverPicture,
  usePastPicture,
} from "../../../ui/rim";
import { ReportSheet } from "../../../ui/report-sheet";
import { ScoreCup } from "../../../ui/score-cup";
import { SharedPhoto, type Shot } from "../../../ui/shared-photo";
import { Text } from "../../../ui/text";
import { WantToTry } from "../../../ui/want-to-try";

/** Someone else's public list. Anyone can save a place to try, or open one to talk about it. */
export default function PublicListScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colours } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { me, list, group, places, problem, isGone, load } = usePublicList(id);
  const [opened, setOpened] = useState<{ place: SharedPlace; shot: Shot }>();
  const choose = useChoices();
  const [isReporting, setIsReporting] = useState(false);
  const height = insets.top + 250;
  const { isPast, onScroll } = usePastPicture(height);

  const { been } = useMemo(() => arrange(places), [places]);
  const cover = been.flatMap(shotsOf);
  const by = list && listed(list.people.map(({ name }) => name));

  const goBack = () => (router.canGoBack() ? router.back() : router.replace("/public"));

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
            onOpen={(comments) =>
              router.push({
                pathname: "/public/[id]/place/[key]",
                params: { id, key: item.key, ...(comments && { comments }) },
              })
            }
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
        <PictureButton label="Back" onPress={goBack}>
          <ChevronLeft size={22} color={onPicture.ink} />
        </PictureButton>
      </View>
      {list && list.ownerId !== me ? (
        <View style={{ position: "absolute", right: 16, top: insets.top + 4 }}>
          <PictureButton
            label="More about this list"
            onPress={() =>
              choose([{ text: "Report this list’s name", onPress: () => setIsReporting(true) }])
            }
          >
            <Ellipsis size={22} color={onPicture.ink} />
          </PictureButton>
        </View>
      ) : null}
      {list && isReporting ? (
        <ReportSheet
          title={`Report “${list.name}”`}
          name={nameOf(group, list.ownerId)}
          what={{ personId: list.ownerId, listId: id }}
          onClose={() => setIsReporting(false)}
          onSent={(isBlocked) => {
            setIsReporting(false);
            if (!isBlocked) return;
            void leaveBehind(list.ownerId);
            goBack();
          }}
        />
      ) : null}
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
  onOpen,
}: {
  group: Group;
  place: SharedPlace;
  onPhoto: (shot: Shot) => void;
  /** With "open" for someone who tapped the comments. */
  onOpen: (comments?: "open") => void;
}) {
  const { colours } = useTheme();
  const comments = visits.reduce((sum, one) => sum + one.comments.length, 0);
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
        {/* Screen readers have the button below for this, and need the name as a heading. */}
        <Pressable accessible={false} onPress={() => onOpen()} style={{ flex: 1, gap: 3 }}>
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
        </Pressable>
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
      <View style={styles.actions}>
        <WantToTry place={place} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            comments > 0
              ? `${countOf(comments, "comment")} on ${place.name}`
              : `Comment on ${place.name}`
          }
          onPress={() => onOpen("open")}
          style={styles.talk}
        >
          <MessageCircle size={18} color={colours.muted} />
          <Text weight={600} size={16} colour={colours.muted}>
            {comments > 0 ? countOf(comments, "comment") : "Comment"}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  words: { marginHorizontal: 20, lineHeight: 24 },
  place: { gap: 8, paddingHorizontal: 20, paddingBottom: 20 },
  head: { flexDirection: "row", alignItems: "center", gap: 14 },
  picture: { width: 84, height: 84, borderRadius: 20, overflow: "hidden" },
  actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 24 },
  talk: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8 },
});
