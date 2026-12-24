import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { ChevronLeft } from "lucide-react-native";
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
import { countOf } from "../../places";
import { onPicture, useTheme } from "../../theme";
import { ListNotice } from "../../ui/list-notice";
import { FoundListRow, ListRow } from "../../ui/list-row";
import { ListsNeedAccount } from "../../ui/lists-need-account";
import { MemberFace } from "../../ui/member-face";
import {
  PictureButton,
  RimWithSeat,
  Saucers,
  StatusBarOverPicture,
  usePastPicture,
} from "../../ui/rim";
import { Text } from "../../ui/text";
import { wordsFor } from "../../ui/work";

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
  const height = insets.top + 190;
  const { isPast, onScroll } = usePastPicture(height);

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
  const photos = photosOf(id, together, found);

  return (
    <View style={{ flex: 1, backgroundColor: colours.background }}>
      <StatusBarOverPicture isPast={isPast} />
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        onScroll={onScroll}
        scrollEventThrottle={32}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
      >
        <RimWithSeat
          height={height}
          picture={photos.length > 0 ? <PhotoWall photos={photos} /> : <Saucers />}
          shaded={photos.length > 0}
          seat={person ? <MemberFace group={group} personId={id} size={84} /> : undefined}
        />
        <View style={styles.page}>
          {person ? (
            <View style={{ alignItems: "center", gap: 4 }}>
              <Text
                accessibilityRole="header"
                weight={600}
                size={28}
                style={{ textAlign: "center" }}
              >
                {person.name}
              </Text>
              {together.length > 0 ? (
                <Text colour={colours.muted}>
                  You’re in {countOf(together.length, "list")} together
                </Text>
              ) : null}
            </View>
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
        <PictureButton
          label="Back"
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/lists"))}
        >
          <ChevronLeft size={22} color={onPicture.ink} />
        </PictureButton>
      </View>
    </View>
  );
}

/** Their own photos, from the lists this phone has opened and from the public ones. */
function photosOf(
  personId: string,
  together: { id: string }[],
  found: NonNullable<PublicPerson>["lists"],
) {
  const shared = together.flatMap(({ id: listId }) =>
    (readListContent(listId)?.entries ?? [])
      .filter((entry) => entry.personId === personId)
      .sort((a, b) => b.addedAt - a.addedAt)
      .flatMap(({ id, visit }) =>
        (visit?.photos ?? []).map((photo) => ({
          photo,
          source: entryPhoto({ listId, personId, id }, photo),
        })),
      ),
  );
  const open = found.flatMap(({ id: listId, photos }) =>
    photos
      .filter((one) => one.personId === personId)
      .map(({ photo, ...at }) => ({ photo, source: entryPhoto({ listId, ...at }, photo, true) })),
  );
  // One visit can be in several lists.
  const all = [...new Map([...shared, ...open].map((one) => [one.photo, one.source])).values()];
  return all.slice(0, all.length >= 6 ? 6 : all.length >= 3 ? 3 : 1);
}

function PhotoWall({ photos }: { photos: ReturnType<typeof entryPhoto>[] }) {
  const { colours } = useTheme();
  const rows = photos.length === 6 ? [photos.slice(0, 3), photos.slice(3)] : [photos];
  return (
    <View style={{ flex: 1, gap: 2, backgroundColor: colours.card }}>
      {rows.map((row) => (
        <View key={row[0]?.uri} style={{ flex: 1, flexDirection: "row", gap: 2 }}>
          {row.map((source) => (
            <Image
              key={source.uri}
              testID="wall-photo"
              source={source}
              resizeMode="cover"
              accessible={false}
              style={{ flex: 1, height: "100%" }}
            />
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: 20, paddingBottom: 24, gap: 28 },
});
