import { useRouter } from "expo-router";
import { Plus } from "lucide-react-native";
import { useState } from "react";
import { FlatList, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useProfile } from "../../account";
import { byUse, findsList } from "../../list-order";
import { acceptInvitation, type Invitation, type SharedList, takeOut } from "../../lists";
import { useEntries } from "../../places";
import { useTheme } from "../../theme";
import { Button, RoundButton } from "../../ui/button";
import { Face } from "../../ui/face";
import { useFreshLists } from "../../ui/fresh-lists";
import { ListRow } from "../../ui/list-row";
import { ListsNeedAccount } from "../../ui/lists-need-account";
import { TextButton } from "../../ui/place-search";
import { StatusBarOverPicture } from "../../ui/rim";
import { SearchBox } from "../../ui/search-bar";
import { Text } from "../../ui/text";
import { useWork } from "../../ui/work";

/** Up to this many are easy to look through. */
const fewLists = 10;
const whoseLists = ["All", "Yours", "Shared with you"] as const;
type Whose = (typeof whoseLists)[number];

export default function ListsScreen() {
  const { colours } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const me = useProfile()?.id;
  const { lists, invitations, asking, problem, refresh } = useFreshLists();
  const entries = useEntries();
  const [text, setText] = useState("");
  const [whose, setWhose] = useState<Whose>("All");
  const isMany = lists.length > fewLists;
  const isSearching = isMany && text.trim() !== "";
  const isMine = ({ ownerId }: SharedList) => ownerId === me;
  // Anything new comes first, then the lists used last.
  const recent = byUse(lists, entries).lists;
  const sorted = [...recent.filter(({ news }) => news > 0), ...recent.filter(({ news }) => !news)];
  const rows: (SharedList | "shared")[] = [];
  if (isMany) {
    const isWanted = (list: SharedList) => whose === "All" || isMine(list) === (whose === "Yours");
    rows.push(...sorted.filter((list) => isWanted(list) && findsList(text, list, me)));
  } else {
    const shared = sorted.filter((list) => !isMine(list));
    rows.push(
      ...sorted.filter(isMine),
      ...(shared.length > 0 ? ["shared" as const] : []),
      ...shared,
    );
  }
  const isEmpty = lists.length === 0 && invitations.length === 0;
  const makeOne = () => router.push({ pathname: "/share/[id]", params: { id: "new" } });

  return (
    <View style={{ flex: 1, backgroundColor: colours.background }}>
      <StatusBarOverPicture isPast />
      {/* Draws only the lists near the screen, because each has photos to fetch. */}
      <FlatList
        data={rows}
        keyExtractor={(row) => (row === "shared" ? row : row.id)}
        renderItem={({ item }) =>
          item === "shared" ? (
            <Text accessibilityRole="header" weight={600} size={20} style={{ marginTop: 10 }}>
              Shared with you
            </Text>
          ) : (
            <ListRow list={item} />
          )
        }
        contentInsetAdjustmentBehavior="never"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={[styles.body, { paddingTop: insets.top + 4, paddingBottom: 32 }]}
        ListHeaderComponent={
          <View style={{ gap: 22 }}>
            <View style={styles.top}>
              <Text
                accessibilityRole="header"
                weight={600}
                size={30}
                style={{ flex: 1, lineHeight: 36 }}
              >
                My lists
              </Text>
              {me ? <RoundButton label="Make a list" icon={Plus} onPress={makeOne} /> : null}
            </View>
            {me && problem ? (
              <View>
                <Text accessibilityRole="alert" weight={600}>
                  {problem}
                </Text>
                {isEmpty ? null : (
                  <Text colour={colours.muted}>
                    These are your lists as this phone last saw them.
                  </Text>
                )}
                <View style={{ alignSelf: "flex-start" }}>
                  <TextButton label="Try again" onPress={refresh} />
                </View>
              </View>
            ) : null}
            {/* The results go above the keyboard instead. */}
            {(isSearching ? [] : invitations).map((invitation) => (
              <Waiting key={invitation.id} invitation={invitation} />
            ))}
            {isMany ? (
              <View style={{ gap: 14 }}>
                <SearchBox
                  label="Find a list"
                  placeholder="Find a list"
                  value={text}
                  onChange={setText}
                />
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled"
                  style={{ marginHorizontal: -20 }}
                  contentContainerStyle={{ gap: 8, paddingHorizontal: 20 }}
                >
                  {whoseLists.map((option) => (
                    <Button
                      key={option}
                      label={option}
                      tone={option === whose ? "accent" : "card"}
                      selected={option === whose}
                      height={44}
                      onPress={() => setWhose(option)}
                    />
                  ))}
                </ScrollView>
              </View>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          isMany ? (
            <Text accessibilityLiveRegion="polite" colour={colours.muted}>
              {text.trim()
                ? `No list or person called “${text.trim()}”.`
                : whose === "Yours"
                  ? "You haven’t made a list yet."
                  : "Nobody has shared a list with you yet."}
            </Text>
          ) : undefined
        }
        ListFooterComponent={
          <>
            {!me ? (
              <ListsNeedAccount />
            ) : !isEmpty ? (
              <Text size={15} colour={colours.muted} style={{ lineHeight: 22 }}>
                Everything you log goes in your diary, which only you see. You choose what goes in
                the other lists.
              </Text>
            ) : asking ? (
              <Text accessibilityLiveRegion="polite" colour={colours.muted}>
                Getting your lists…
              </Text>
            ) : problem ? null : (
              <View style={{ gap: 18 }}>
                <Text colour={colours.muted} style={{ lineHeight: 24 }}>
                  Make a list to put some of your visits together. Keep it to yourself, or share it
                  with people you choose or with everyone. They see only what you put in it.
                </Text>
                <Button
                  label="Make your first list"
                  icon={Plus}
                  onPress={makeOne}
                  style={{ borderRadius: 18 }}
                />
              </View>
            )}
          </>
        }
      />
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
  top: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 12 },
  waiting: { gap: 14, padding: 16, borderRadius: 24 },
  // Side by side while they fit, and one above the other in large text.
  answers: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  answer: { flexGrow: 1, borderRadius: 14 },
});
