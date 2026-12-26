import { useLocalSearchParams, useRouter } from "expo-router";
import { ChevronDown, ChevronRight, Plus, UsersRound } from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  AppState,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AccountProblem } from "../../../account";
import {
  arrange,
  cupsOf,
  type Group,
  nameOf,
  namesOf,
  type News,
  pickTogether,
  type SharedPlace,
  shotsOf,
} from "../../../list-places";
import { markSeen } from "../../../lists";
import { capital, countOf, dateName, today } from "../../../places";
import { onPicture, useTheme } from "../../../theme";
import { Button } from "../../../ui/button";
import { Choices } from "../../../ui/choices";
import { KindPicture } from "../../../ui/kind-picture";
import { ListNotice } from "../../../ui/list-notice";
import { FaceStack } from "../../../ui/member-face";
import {
  Fade,
  PictureTitle,
  RimWithSeat,
  Saucers,
  StatusBarOverPicture,
  usePastPicture,
} from "../../../ui/rim";
import { PublicQuestion } from "../../../ui/public-question";
import { MyCup, OtherCup, pairWidth } from "../../../ui/score-pair";
import { useSharedList } from "../../../ui/shared-list";
import { SharedPhoto } from "../../../ui/shared-photo";
import { beenTooLink, sharedPlaceLink, SharedPlaceRow } from "../../../ui/shared-place-row";
import { Text } from "../../../ui/text";
import { WantMark } from "../../../ui/want-mark";

type Tab = "been" | "try";
const cup = 68;

/** A list that several people put places in. */
export default function SharedListScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { list, content, places, group, problem, isGone, news, arrived, refresh } =
    useSharedList(id);
  const [tab, setTab] = useState<Tab>("been");
  const [isPulled, setIsPulled] = useState(false);
  const { colours } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const height = insets.top + 276;
  const { isPast, onScroll } = usePastPicture(height);
  const { latest, been, toTry } = useMemo(() => arrange(places), [places]);
  const isTry = tab === "try";
  const [isPicking, setIsPicking] = useState(false);
  const canPick = isTry && group.isTogether === true && toTry.length > 0;
  const picked = useMemo(() => pickTogether(group, toTry), [group, toTry]);
  const isPair = group.people.length === 2;
  const isMine = group.me !== undefined && group.me === group.ownerId;

  // Runs after what arrived has been drawn, so that nothing is marked as seen unseen.
  useEffect(() => {
    if (!arrived || AppState.currentState === "background") return;
    markSeen(id, arrived.asOf).catch((error: unknown) => {
      // It stays new until next time.
      if (!(error instanceof AccountProblem)) console.error(error);
    });
  }, [arrived, id]);

  useEffect(() => {
    if (!isGone) return;
    Alert.alert(
      "You can’t open this list any more",
      "It was deleted or made private, or you’re no longer in it.",
    );
    if (router.canGoBack()) router.back();
    else router.replace("/");
  }, [isGone, router]);

  const pull = async () => {
    setIsPulled(true);
    await refresh();
    setIsPulled(false);
  };
  const { mine, other } = latest ? cupsOf(latest, group.me) : {};
  const shots = isTry || !latest ? [] : shotsOf(latest);

  return (
    <View style={{ flex: 1, backgroundColor: colours.background }}>
      <StatusBarOverPicture isPast={isPast} />
      <FlatList
        // Starts at the top again when what it lists changes.
        key={tab}
        data={!isTry ? been : canPick && isPicking ? picked : toTry}
        keyExtractor={({ key }) => key}
        renderItem={({ item }) => <SharedPlaceRow group={group} place={item} />}
        contentInsetAdjustmentBehavior="never"
        onScroll={onScroll}
        refreshControl={
          <RefreshControl
            refreshing={isPulled}
            onRefresh={() => void pull()}
            progressViewOffset={insets.top}
            tintColor={onPicture.ink}
          />
        }
        contentContainerStyle={{ paddingBottom: insets.bottom + 120 }}
        ListHeaderComponent={
          <>
            <RimWithSeat
              height={height}
              picture={
                <SharedPhoto
                  group={group}
                  shots={shots}
                  fallback={
                    isTry || !latest ? (
                      <Saucers />
                    ) : (
                      <KindPicture kind={latest.place.kind} top={insets.top - 42} scale={1.1} />
                    )
                  }
                  style={{ flex: 1 }}
                />
              }
              shaded={shots.length > 0}
              colour={isTry ? colours.highlight : colours.accent}
              seatWidth={!isTry && other ? pairWidth(cup) : undefined}
              seat={
                isTry ? (
                  <WantMark size={84} />
                ) : latest ? (
                  <View style={styles.pair}>
                    <MyCup
                      group={group}
                      score={mine}
                      size={cup}
                      onAdd={() => router.push(beenTooLink(group, latest))}
                      addLabel={`I’ve been too, ${latest.place.name}`}
                    />
                    {other ? <OtherCup group={group} other={other} size={cup} /> : null}
                  </View>
                ) : undefined
              }
              left={
                <SideTab
                  label="Been"
                  count={been.length}
                  selected={!isTry}
                  onPress={() => setTab("been")}
                />
              }
              right={
                <SideTab
                  end
                  label="Want to try"
                  count={toTry.length}
                  selected={isTry}
                  onPress={() => setTab("try")}
                />
              }
            >
              <View style={[styles.top, { marginTop: insets.top + 4 }]}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${list?.name ?? "List"}, see all your lists`}
                  onPress={() => router.dismissTo("/lists")}
                  style={styles.name}
                >
                  <Text
                    weight={600}
                    size={17}
                    colour={onPicture.ink}
                    numberOfLines={1}
                    style={{ flexShrink: 1 }}
                  >
                    {list?.name ?? "My lists"}
                  </Text>
                  <ChevronDown size={18} color={onPicture.ink} />
                </Pressable>
                {list ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${isMine ? "Edit list" : "People"}, ${namesOf(
                      group,
                      group.people.map((person) => person.id),
                    )}`}
                    onPress={() =>
                      router.push({ pathname: "/share/[id]", params: { id: list.id } })
                    }
                    style={styles.people}
                  >
                    <FaceStack
                      group={group}
                      ids={group.people.map((person) => person.id)}
                      size={28}
                      most={2}
                      edge="#2A2C36"
                    />
                    <Text weight={600} size={16} colour={onPicture.ink} maxFontSizeMultiplier={1.3}>
                      {isMine ? "Edit list" : "People"}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
              {isTry ? (
                <PictureTitle
                  title={toTry.length > 0 ? "Where next?" : "Where do you want to go next?"}
                />
              ) : latest ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => router.push(sharedPlaceLink(id, latest))}
                  accessibilityLabel={`${latest.place.name}, ${latestLine(group, latest)}`}
                  style={{ flex: 1 }}
                >
                  <PictureTitle title={latest.place.name} text={latestLine(group, latest)} />
                </Pressable>
              ) : content ? (
                <PictureTitle title="Nothing here yet" />
              ) : null}
            </RimWithSeat>
            <View style={{ height: 22 }} />
            {problem ? (
              <ListNotice problem={problem} asOf={content?.asOf} onRetry={() => void refresh()} />
            ) : null}
            {list?.audience === "public" && !isMine && (list.shown ?? null) === null ? (
              <PublicQuestion
                list={list}
                visits={
                  content?.entries.filter((one) => one.visit && one.personId === group.me).length ??
                  0
                }
              />
            ) : null}
            {news ? <WhatsNew group={group} news={news} /> : null}
            {!isTry && group.isTogether && been.length > 0 ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push({ pathname: "/list/[id]/compare", params: { id } })}
                style={[styles.compare, { backgroundColor: colours.card }]}
              >
                <UsersRound size={20} color={colours.accent} />
                <Text weight={600} style={{ flex: 1 }}>
                  How your tastes compare
                </Text>
                <ChevronRight size={20} color={colours.muted} />
              </Pressable>
            ) : null}
            {canPick ? (
              <Choices
                choices={[
                  { key: "all", label: "All" },
                  {
                    key: "interested",
                    label: isPair ? "Both interested" : "Interested",
                    count: picked.length,
                  },
                ]}
                chosen={isPicking ? "interested" : "all"}
                onChoose={(key) => setIsPicking(key === "interested")}
                style={{ marginBottom: 20 }}
              />
            ) : null}
          </>
        }
        ListEmptyComponent={
          !content ? (
            problem || isGone ? undefined : (
              <ActivityIndicator accessibilityLabel="Opening the list" color={colours.muted} />
            )
          ) : canPick ? (
            <Text colour={colours.muted} style={styles.empty}>
              {isPair
                ? "Nothing you’re both interested in yet. Tap the star on each place you’d go to."
                : "Nobody is interested in a place yet. Tap the star on each one you’d go to."}
            </Text>
          ) : isTry ? (
            <Text colour={colours.muted} style={styles.empty}>
              Heard about somewhere good? Add it here for everyone in this list.
            </Text>
          ) : latest ? undefined : (
            <Text colour={colours.muted} style={styles.empty}>
              Add somewhere you’ve been to start this list.
            </Text>
          )
        }
      />
      {/* Photos keep passing under the clock, and its colour can't suit them all. */}
      {isPast ? (
        <View
          pointerEvents="none"
          style={[styles.clock, { height: insets.top, backgroundColor: colours.background }]}
        />
      ) : null}
      {list ? (
        <View
          pointerEvents="box-none"
          style={[styles.bottom, { paddingBottom: Math.max(insets.bottom, 14) }]}
        >
          <Fade />
          <Button
            label={`Add to ${list.name}`}
            icon={Plus}
            onPress={() =>
              router.push({ pathname: isTry ? "/want" : "/log", params: { listId: id } })
            }
            style={{ borderRadius: 18 }}
          />
        </View>
      ) : null}
    </View>
  );
}

/** "Sam just reviewed it too", or when it was if that wasn't today. */
function latestLine(group: Group, place: SharedPlace) {
  const last = place.visits.reduce((a, b) => (b.addedAt > a.addedAt ? b : a));
  const name = nameOf(group, last.personId);
  const too = place.scores.length > 1 ? " too" : "";
  const day = today(new Date(last.addedAt * 1000));
  const line =
    day === today()
      ? `${name} just reviewed it${too}`
      : `${name} reviewed it${too}, ${dateName(day)}`;
  return [line, place.sharesName ? place.place.address : undefined].filter(Boolean).join("\n");
}

function WhatsNew({ group, news }: { group: Group; news: News }) {
  const { colours } = useTheme();
  return (
    <View accessible style={[styles.news, { backgroundColor: colours.card }]}>
      <FaceStack group={group} ids={news.from} size={34} most={2} edge={colours.card} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text weight={600}>
          {news.total} new from {namesOf(group, news.from)}
        </Text>
        <Text size={15} colour={colours.muted}>
          {capital(news.text)}
        </Text>
      </View>
    </View>
  );
}

function SideTab({
  label,
  count,
  selected,
  end = false,
  onPress,
}: {
  label: string;
  count: number;
  selected: boolean;
  end?: boolean;
  onPress: () => void;
}) {
  const { colours } = useTheme();
  const textAlign = end ? "right" : "left";
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityValue={{ text: countOf(count, "place") }}
      accessibilityState={{ selected }}
      hitSlop={10}
      onPress={onPress}
      style={{ gap: 1 }}
    >
      <Text
        weight={600}
        size={17}
        colour={selected ? colours.ink : colours.muted}
        maxFontSizeMultiplier={1.2}
        style={{ textAlign }}
      >
        {label}
      </Text>
      <Text size={14} colour={colours.muted} maxFontSizeMultiplier={1.3} style={{ textAlign }}>
        {countOf(count, "place")}
      </Text>
      <View
        style={[styles.underline, { backgroundColor: selected ? colours.accent : "transparent" }]}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  top: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 16,
    paddingHorizontal: 20,
  },
  name: { flexShrink: 1, minHeight: 44, flexDirection: "row", alignItems: "center", gap: 6 },
  people: {
    minHeight: 44,
    paddingLeft: 7,
    paddingRight: 14,
    borderRadius: 22,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: onPicture.button,
  },
  pair: { flexDirection: "row", gap: 2 },
  empty: { textAlign: "center", paddingHorizontal: 20 },
  clock: { position: "absolute", left: 0, right: 0, top: 0 },
  underline: { height: 3, borderRadius: 2, marginTop: 6 },
  news: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginHorizontal: 20,
    marginBottom: 24,
    padding: 14,
    borderRadius: 18,
  },
  compare: {
    minHeight: 52,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginHorizontal: 20,
    marginBottom: 24,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 18,
  },
  bottom: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: 48,
    paddingHorizontal: 20,
  },
});
