import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Switch, View } from "react-native";
import { AccountProblem, useProfile } from "../account";
import { refreshLists, type SharedList, useLists } from "../lists";
import { listed } from "../places";
import { useTheme } from "../theme";
import { Text } from "./text";
import { Tick } from "./tick";

/** The lists this person can put something in. None without an account. */
function useOpenLists() {
  const { lists } = useLists();
  return useProfile() ? lists : [];
}

/** Which lists are ticked in a form that saves later. `before` is what it was in already. */
export function useListTicks(before: string[] = [], alsoTicked?: string) {
  const [ticked, setTicked] = useState(alsoTicked ? [...before, alsoTicked] : before);
  const open = useOpenLists();
  const canSee = (id: string) => open.some((list) => list.id === id);
  return {
    ticked,
    onTick: (id: string, isOn: boolean) =>
      setTicked((now) => [...now.filter((other) => other !== id), ...(isOn ? [id] : [])]),
    // Nothing goes in a list whose tick the person couldn't see. What it was in before stays, because
    // this phone may only not have heard of that list yet.
    added: ticked.filter((id) => !before.includes(id) && canSee(id)),
    removed: before.filter((id) => !ticked.includes(id)),
  };
}

const whatOthersSee = {
  visit:
    "People in a list see the place, score, date, dishes, photos and whether you’d go back. Never the price or who was there.",
  want: "People in a list see the place. Never your note.",
};

/** Offers this person's lists. Shows nothing to someone who has none. */
export function ListTicks({
  of,
  ticked,
  onTick,
  note,
}: {
  of: keyof typeof whatOthersSee;
  ticked: string[];
  onTick: (listId: string, isOn: boolean) => void;
  /** For a visit with a note: whether the people in its lists may read it. */
  note?: { isShared: boolean; onShare: (isShared: boolean) => void };
}) {
  const { colours } = useTheme();
  const me = useProfile()?.id;
  const lists = useOpenLists();
  const isPublic = lists.some((list) => ticked.includes(list.id) && showsToEveryone(list, me));
  useEffect(() => {
    if (!me) return;
    // A new phone may not have heard of any yet. Without signal, the last answer does.
    refreshLists().catch((error: unknown) => {
      if (!(error instanceof AccountProblem)) console.error(error);
    });
  }, [me]);
  if (lists.length === 0) return null;
  return (
    <View style={{ gap: 6, marginTop: 14 }}>
      <Text accessibilityRole="header" weight={600} size={17}>
        Put it in a list
      </Text>
      <Text size={15} colour={colours.muted}>
        {whatOthersSee[of]}
      </Text>
      <View>
        {lists.map((list) => {
          const checked = ticked.includes(list.id);
          const who = whoSees(list, me);
          return (
            <Pressable
              key={list.id}
              accessibilityRole="checkbox"
              accessibilityLabel={`${list.name}, ${who}`}
              accessibilityState={{ checked }}
              onPress={() => onTick(list.id, !checked)}
              style={styles.list}
            >
              <View style={{ flex: 1, gap: 1 }}>
                <Text weight={600} size={17}>
                  {list.name}
                </Text>
                <Text size={14} colour={colours.muted}>
                  {who}
                </Text>
              </View>
              <Tick checked={checked} />
            </Pressable>
          );
        })}
      </View>
      {note && lists.some(({ id }) => ticked.includes(id)) ? (
        <View style={styles.list}>
          <View style={{ flex: 1, gap: 1 }}>
            <Text weight={600} size={17}>
              Share this note
            </Text>
            <Text size={14} colour={colours.muted}>
              {!note.isShared
                ? "Only you can read it"
                : isPublic
                  ? "Anyone can read it, because one of these lists is public"
                  : "People in these lists can read it"}
            </Text>
          </View>
          <Switch
            accessibilityLabel="Share this note"
            accessibilityHint={
              isPublic ? "Lets anyone read it" : "Lets people in these lists read it"
            }
            value={note.isShared}
            onValueChange={note.onShare}
            trackColor={{ true: colours.accent }}
          />
        </View>
      ) : null}
    </View>
  );
}

/** Whether what this person puts in it can be seen by anyone at all. */
const showsToEveryone = ({ audience, ownerId, shown }: SharedList, me: string | undefined) =>
  audience === "public" && (ownerId === me || shown === true);

function whoSees(list: SharedList, me: string | undefined) {
  const { audience, people } = list;
  if (audience === "me") return "Only you";
  if (showsToEveryone(list, me)) return "Public, so anyone can see it";
  const others = people.filter(({ id, joined }) => joined && id !== me).map(({ name }) => name);
  if (others.length === 0) return "Nobody else has joined yet";
  return `With ${others.length > 3 ? `${others[0]} and ${others.length - 1} others` : listed(others)}`;
}

const styles = StyleSheet.create({
  list: { minHeight: 60, paddingVertical: 8, flexDirection: "row", alignItems: "center", gap: 14 },
});
