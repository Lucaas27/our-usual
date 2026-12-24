import { useRouter } from "expo-router";
import { ChevronLeft, Plus } from "lucide-react-native";
import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useProfile } from "../account";
import { acceptInvitation, type Invitation, takeOut } from "../lists";
import { useTheme } from "../theme";
import { Button, RoundButton } from "../ui/button";
import { Face } from "../ui/face";
import { useFreshLists } from "../ui/fresh-lists";
import { DiaryRow, ListRow, PublicListsRow } from "../ui/list-row";
import { ListsNeedAccount } from "../ui/lists-need-account";
import { TextButton } from "../ui/place-search";
import { StatusBarOverPicture } from "../ui/rim";
import { Text } from "../ui/text";
import { useWork } from "../ui/work";

export default function ListsScreen() {
  const { colours } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const me = useProfile()?.id;
  const { lists, invitations, asking, problem, refresh } = useFreshLists();
  const mine = lists.filter(({ ownerId }) => ownerId === me);
  const shared = lists.filter(({ ownerId }) => ownerId !== me);
  const isEmpty = lists.length === 0 && invitations.length === 0;
  const makeOne = () => router.push({ pathname: "/share/[id]", params: { id: "new" } });

  return (
    <View style={{ flex: 1, backgroundColor: colours.background }}>
      <StatusBarOverPicture isPast />
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={[
          styles.body,
          { paddingTop: insets.top + 4, paddingBottom: insets.bottom + 24 },
        ]}
      >
        <View style={styles.top}>
          <RoundButton
            label="Back"
            icon={ChevronLeft}
            onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
          />
          {me ? <RoundButton label="Make a list" icon={Plus} onPress={makeOne} /> : null}
        </View>
        <Text accessibilityRole="header" weight={600} size={30} style={{ lineHeight: 36 }}>
          Your lists
        </Text>
        {me && problem ? (
          <View>
            <Text accessibilityRole="alert" weight={600}>
              {problem}
            </Text>
            {isEmpty ? null : (
              <Text colour={colours.muted}>These are your lists as this phone last saw them.</Text>
            )}
            <View style={{ alignSelf: "flex-start" }}>
              <TextButton label="Try again" onPress={refresh} />
            </View>
          </View>
        ) : null}
        {invitations.map((invitation) => (
          <Waiting key={invitation.id} invitation={invitation} />
        ))}
        <DiaryRow onPress={() => router.dismissTo("/")} />
        {mine.map((list) => (
          <ListRow key={list.id} list={list} />
        ))}
        {shared.length > 0 ? (
          <Text accessibilityRole="header" weight={600} size={20} style={{ marginTop: 10 }}>
            Shared with you
          </Text>
        ) : null}
        {shared.map((list) => (
          <ListRow key={list.id} list={list} />
        ))}
        {me ? (
          <>
            <Text accessibilityRole="header" weight={600} size={20} style={{ marginTop: 10 }}>
              From everyone
            </Text>
            <PublicListsRow />
          </>
        ) : null}
        {!me ? (
          <ListsNeedAccount />
        ) : !isEmpty ? (
          <Text size={15} colour={colours.muted} style={{ lineHeight: 22 }}>
            Everything you log goes in your diary, which only you see. You choose what goes in the
            other lists.
          </Text>
        ) : asking ? (
          <Text accessibilityLiveRegion="polite" colour={colours.muted}>
            Getting your lists…
          </Text>
        ) : problem ? null : (
          <View style={{ gap: 18 }}>
            <Text colour={colours.muted} style={{ lineHeight: 24 }}>
              Make a list to put some of your visits together. Keep it to yourself, or share it with
              people you choose or with everyone. They see only what you put in it.
            </Text>
            <Button
              label="Make your first list"
              icon={Plus}
              onPress={makeOne}
              style={{ borderRadius: 18 }}
            />
          </View>
        )}
      </ScrollView>
    </View>
  );
}

/** Someone who already shares a list with this person has asked them into another. */
function Waiting({ invitation: { id, name, from, audience } }: { invitation: Invitation }) {
  const { colours } = useTheme();
  const me = useProfile()?.id;
  const { busy, problem, run } = useWork();
  return (
    <View style={[styles.waiting, { backgroundColor: colours.card }]}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
        <Face name={from} size={44} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text weight={600} size={17}>
            {from} invited you to “{name}”
          </Text>
          <Text size={15} colour={colours.muted}>
            If you join, the people in it see your name, your photo and what you put in it.
            {audience === "public"
              ? " This list is public, so everyone else in TasteDiary sees that too."
              : ""}
          </Text>
        </View>
      </View>
      {problem ? (
        <Text accessibilityRole="alert" weight={600}>
          {problem}
        </Text>
      ) : null}
      <View style={styles.answers}>
        <Button
          label="Join"
          accessibilityLabel={`Join ${name}`}
          height={46}
          disabled={busy}
          onPress={() => run(() => acceptInvitation(id, audience === "public"))}
          style={styles.answer}
        />
        <Button
          label="No thanks"
          accessibilityLabel={`No thanks to ${name}`}
          tone="float"
          height={46}
          disabled={busy}
          onPress={() => run(async () => void (me && (await takeOut(id, me))))}
          style={styles.answer}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: 22, paddingHorizontal: 20 },
  top: { flexDirection: "row", justifyContent: "space-between" },
  waiting: { gap: 14, padding: 16, borderRadius: 24 },
  // Side by side while they fit, and one above the other in large text.
  answers: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  answer: { flexGrow: 1, borderRadius: 14 },
});
