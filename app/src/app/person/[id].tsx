import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { ChevronLeft, Ellipsis } from "lucide-react-native";
import { useCallback, useState } from "react";
import { ActivityIndicator, Image, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useProfile } from "../../account";
import type { Group } from "../../list-places";
import {
  entryPhoto,
  type PublicPerson,
  readListContent,
  readPublicPerson,
  useLists,
} from "../../lists";
import { countOf, toDate } from "../../places";
import { block, leaveBehind } from "../../safety";
import { onPicture, useTheme } from "../../theme";
import { useConfirm } from "../../ui/confirm";
import { useChoices } from "../../ui/dots";
import { ListNotice } from "../../ui/list-notice";
import { FoundListRow, ListRow } from "../../ui/list-row";
import { ListsNeedAccount } from "../../ui/lists-need-account";
import { MemberFace } from "../../ui/member-face";
import { ProfileTop, useProfileHeight } from "../../ui/profile-top";
import { ReportSheet } from "../../ui/report-sheet";
import { PictureButton, StatusBarOverPicture, usePastPicture } from "../../ui/rim";
import { Text } from "../../ui/text";
import { useWork, wordsFor } from "../../ui/work";

/** Someone else, with the lists of theirs that this person may see. */
export default function PersonScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colours } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const me = useProfile()?.id;
  const together = useLists().lists.filter(({ people }) =>
    people.some((one) => one.id === id && one.joined),
  );
  // Undefined while asking, and null for someone who shows nothing to everyone.
  const [open, setOpen] = useState<NonNullable<PublicPerson> | null>();
  const [problem, setProblem] = useState<string>();
  const { isPast, onScroll } = usePastPicture(useProfileHeight());

  const load = useCallback(async () => {
    try {
      setOpen((await readPublicPerson(id)) ?? null);
      setProblem(undefined);
    } catch (error) {
      setProblem(wordsFor(error));
    }
  }, [id]);
  useFocusEffect(
    useCallback(() => {
      if (me) void load();
    }, [me, load]),
  );

  const shared = together[0];
  const found = open?.lists.filter((list) => !together.some((one) => one.id === list.id)) ?? [];
  const person = shared?.people.find((one) => one.id === id) ?? open?.person;
  const group: Group = shared
    ? { listId: shared.id, me, ownerId: shared.ownerId, people: shared.people }
    : {
        listId: open?.lists[0]?.id ?? "",
        me,
        people: open ? [open.person] : [],
        isPublic: open?.lists[0] !== undefined,
      };
  const photo = photoOf(id, together, found);

  const choose = useChoices();
  const confirm = useConfirm();
  const { busy, problem: notBlocked, run } = useWork();
  const [isReporting, setIsReporting] = useState(false);
  const goBack = () => (router.canGoBack() ? router.back() : router.replace("/lists"));
  const leave = async () => {
    await leaveBehind(id);
    goBack();
  };
  const askToBlock = (name: string) =>
    confirm(
      `Block ${name}?`,
      `You won’t see each other’s lists, visits or comments anywhere in TasteDiary.\n\n${name} leaves your lists, and you leave ${name}’s. Unblocking doesn’t undo that.`,
      "Block",
      () =>
        run(async () => {
          await block(id);
          await leave();
        }),
    );

  return (
    <View style={{ flex: 1, backgroundColor: colours.background }}>
      <StatusBarOverPicture isPast={isPast} />
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        onScroll={onScroll}
        scrollEventThrottle={32}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
      >
        <ProfileTop
          name={person?.name}
          text={
            person && together.length > 0
              ? `You’re in ${countOf(together.length, "list")} together`
              : undefined
          }
          photo={
            photo ? (
              <Image
                testID="profile-picture"
                source={photo}
                resizeMode="cover"
                accessible={false}
                style={{ flex: 1, backgroundColor: colours.card }}
              />
            ) : undefined
          }
          face={person ? <MemberFace group={group} personId={id} size={76} /> : undefined}
        />
        {notBlocked ? (
          <Text accessibilityRole="alert" weight={600} style={{ margin: 20 }}>
            {notBlocked}
          </Text>
        ) : null}
        <View style={styles.page}>
          {person && open?.joinedIn ? (
            <Text colour={colours.muted}>{joinedName(open.joinedIn)}</Text>
          ) : null}
          {together.length + found.length > 0 ? (
            <View style={{ gap: 18 }}>
              <Text accessibilityRole="header" weight={600} size={20}>
                Lists you can see
              </Text>
              {together.map((list) => (
                <ListRow key={list.id} list={list} isTogether />
              ))}
              {found.map((list) => (
                <FoundListRow key={list.id} list={list} />
              ))}
            </View>
          ) : null}
        </View>
        {!me ? (
          <View style={{ marginHorizontal: 20 }}>
            <ListsNeedAccount />
          </View>
        ) : problem ? (
          <ListNotice problem={problem} onRetry={() => void load()} />
        ) : open === undefined ? (
          <ActivityIndicator accessibilityLabel="Looking for public lists" color={colours.muted} />
        ) : !person ? (
          <Text colour={colours.muted} style={{ marginHorizontal: 20, lineHeight: 24 }}>
            You can’t see this profile any more. You only see people you share a list with, or who
            show themselves in a public one.
          </Text>
        ) : null}
      </ScrollView>
      <View style={{ position: "absolute", left: 16, top: insets.top + 4 }}>
        <PictureButton label="Back" onPress={goBack}>
          <ChevronLeft size={22} color={onPicture.ink} />
        </PictureButton>
      </View>
      {person && id !== me && !busy ? (
        <View style={{ position: "absolute", right: 16, top: insets.top + 4 }}>
          <PictureButton
            label={`Report or block ${person.name}`}
            onPress={() =>
              choose([
                { text: `Report ${person.name}`, onPress: () => setIsReporting(true) },
                {
                  text: `Block ${person.name}`,
                  isDestructive: true,
                  onPress: () => askToBlock(person.name),
                },
              ])
            }
          >
            <Ellipsis size={22} color={onPicture.ink} />
          </PictureButton>
        </View>
      ) : null}
      {isReporting && person ? (
        <ReportSheet
          title={`Report ${person.name}`}
          name={person.name}
          what={{ personId: id }}
          onClose={() => setIsReporting(false)}
          onSent={(isBlocked) => {
            setIsReporting(false);
            if (isBlocked) run(leave);
          }}
        />
      ) : null}
    </View>
  );
}

/** "Joined December 2026", always with the year. */
const joinedName = (month: string) =>
  `Joined ${toDate(`${month}-01`).toLocaleDateString("en-GB", { month: "long", year: "numeric" })}`;

/** One of their own photos, from a list this phone has opened or from a public one. */
function photoOf(
  personId: string,
  together: { id: string }[],
  found: NonNullable<PublicPerson>["lists"],
) {
  const shared = together.flatMap(({ id: listId }) =>
    (readListContent(listId)?.entries ?? [])
      .filter((entry) => entry.personId === personId)
      .sort((a, b) => b.addedAt - a.addedAt)
      .flatMap(({ id, visit }) =>
        (visit?.photos ?? []).map((photo) => entryPhoto({ listId, personId, id }, photo)),
      ),
  );
  const open = found.flatMap(({ id: listId, photos }) =>
    photos
      .filter((one) => one.personId === personId)
      .map(({ photo, ...at }) => entryPhoto({ listId, ...at }, photo, true)),
  );
  return [...shared, ...open][0];
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 24, gap: 18 },
});
