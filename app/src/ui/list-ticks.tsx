import { useRouter } from "expo-router";
import { ChevronRight } from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, Switch, View } from "react-native";
import { AccountProblem, useProfile } from "../account";
import { byUse, findsList } from "../list-order";
import { refreshLists, type SharedList, useLists } from "../lists";
import { listed, useEntries, useWants } from "../places";
import { useTheme } from "../theme";
import { Button } from "./button";
import { SearchBox } from "./search-bar";
import { Sheet } from "./sheet";
import { Text } from "./text";
import { Tick } from "./tick";

/** The lists this person can put something in. None without an account. */
function useOpenLists() {
  const { lists } = useLists();
  return useProfile() ? lists : [];
}

/** The server files no more than this from one person in one list. */
const mostInList = 500;

/** Says whether a list has as much of this person's as it takes. */
function useIsFull() {
  const visits = useEntries();
  const wants = useWants();
  const count = useMemo(() => {
    const all = [...visits.map(({ visit }) => visit), ...wants].flatMap(({ lists }) => lists);
    const counted = new Map<string, number>();
    for (const id of all) counted.set(id, (counted.get(id) ?? 0) + 1);
    return counted;
  }, [visits, wants]);
  return (id: string) => (count.get(id) ?? 0) >= mostInList;
}

/** Says whether this person must accept the rules before they add to a list. */
function useNeedsRules() {
  const rules = useProfile()?.rules;
  return (list: SharedList | undefined) => Boolean(rules) && list?.audience === "public";
}

/**
 * Which lists are ticked in a form that saves later. `before` is what it was in already, and `kept`
 * what was ticked in a draft that is picked up again.
 */
export function useListTicks(before: string[] = [], alsoTicked?: string, kept?: string[]) {
  const isFull = useIsFull();
  const needsRules = useNeedsRules();
  const open = useOpenLists();
  const [first] = useState(
    alsoTicked && !isFull(alsoTicked) && !needsRules(open.find(({ id }) => id === alsoTicked))
      ? [...before, alsoTicked]
      : before,
  );
  const [ticked, setTicked] = useState(kept ?? first);
  const canSee = (id: string) => open.some((list) => list.id === id);
  return {
    ticked,
    /** Whether someone ticked or unticked any. */
    isChanged: ticked.length !== first.length || ticked.some((id) => !first.includes(id)),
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

/** Up to this many are all shown. */
const fewLists = 5;

/** Offers this person's lists. Shows nothing to someone who has none. */
export function ListTicks({
  of,
  ticked,
  onTick: onTicked,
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
  // The ones that were ticked when this opened, or when the sheet closed. A row never moves, or goes,
  // because someone taps it.
  const [lead, setLead] = useState(ticked);
  const [isChoosing, setIsChoosing] = useState(false);
  // What was ticked when this opened has its place already, and can be put back.
  const [had] = useState(ticked);
  const router = useRouter();
  const needsRules = useNeedsRules();
  const onTick = (listId: string, isOn: boolean) => {
    if (!isOn || !needsRules(lists.find(({ id }) => id === listId))) return onTicked(listId, isOn);
    // The rules would open underneath the sheet.
    setLead(ticked);
    setIsChoosing(false);
    router.push("/rules");
  };
  const isFull = useIsFull();
  const full = lists.filter(({ id }) => isFull(id) && !had.includes(id)).map(({ id }) => id);
  const recent = byUse(lists, useEntries()).lists;
  const first = recent.filter(({ id }) => lead.includes(id));
  const others = recent.filter(({ id }) => !lead.includes(id));
  const shown =
    lists.length <= fewLists ? lists : [...first, ...others].slice(0, Math.max(3, first.length));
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
        {shown.map((list) => (
          <ListTick key={list.id} list={list} ticked={ticked} full={full} onTick={onTick} />
        ))}
        {shown.length < lists.length ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => setIsChoosing(true)}
            style={styles.list}
          >
            <Text weight={600} size={17} colour={colours.accent} style={{ flex: 1 }}>
              {`All ${lists.length} lists`}
            </Text>
            <ChevronRight size={20} color={colours.accent} />
          </Pressable>
        ) : null}
      </View>
      {isChoosing ? (
        <ListSheet
          lists={lists}
          ticked={ticked}
          full={full}
          onTick={onTick}
          onClose={() => {
            setLead(ticked);
            setIsChoosing(false);
          }}
        />
      ) : null}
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

function ListTick({
  list,
  ticked,
  full,
  onTick,
}: {
  list: SharedList;
  ticked: string[];
  /** Those that take no more from this person. */
  full: string[];
  onTick: (listId: string, isOn: boolean) => void;
}) {
  const { colours } = useTheme();
  const checked = ticked.includes(list.id);
  const isFull = full.includes(list.id) && !checked;
  const me = useProfile()?.id;
  const who = isFull ? `Full. You can add up to ${mostInList}.` : whoSees(list, me);
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={`${list.name}, ${who}`}
      accessibilityState={{ checked, disabled: isFull }}
      disabled={isFull}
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
      {isFull ? null : <Tick checked={checked} />}
    </Pressable>
  );
}

/** Every list, for someone with too many to show in a form. */
function ListSheet({
  lists,
  ticked,
  full,
  onTick,
  onClose,
}: {
  lists: SharedList[];
  ticked: string[];
  full: string[];
  onTick: (listId: string, isOn: boolean) => void;
  onClose: () => void;
}) {
  const { colours } = useTheme();
  const me = useProfile()?.id;
  const [text, setText] = useState("");
  // As it opened, so that no row moves away from under a finger.
  const [before] = useState(ticked);
  const entries = useEntries();
  const { lists: recent, isUsed } = byUse(lists, entries);
  const others = recent.filter(({ id }) => !before.includes(id));
  const lately = others.filter(isUsed).slice(0, 3);
  const groups = text.trim()
    ? [{ title: undefined, lists: recent.filter((list) => findsList(text, list, me)) }]
    : [
        { title: "Ticked", lists: recent.filter(({ id }) => before.includes(id)) },
        { title: "Used lately", lists: lately },
        {
          title: "All lists",
          lists: others
            .filter((list) => !lately.includes(list))
            .sort((a, b) => a.name.localeCompare(b.name, "en-GB")),
        },
      ];
  const rows = groups.filter((group) => group.lists.length > 0);
  return (
    <Sheet
      title="Which lists?"
      onClose={onClose}
      footer={<Button label="Done" onPress={onClose} style={{ borderRadius: 18 }} />}
    >
      <SearchBox label="Find a list" placeholder="Find a list" value={text} onChange={setText} />
      {rows.map((group) => (
        <View key={group.title ?? "found"}>
          {group.title ? (
            <Text accessibilityRole="header" size={15} colour={colours.muted} style={styles.title}>
              {group.title}
            </Text>
          ) : null}
          {group.lists.map((list) => (
            <ListTick key={list.id} list={list} ticked={ticked} full={full} onTick={onTick} />
          ))}
        </View>
      ))}
      {rows.length === 0 ? (
        <Text accessibilityLiveRegion="polite" colour={colours.muted}>
          {`No list or person called “${text.trim()}”.`}
        </Text>
      ) : null}
    </Sheet>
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
  title: { paddingTop: 8, paddingBottom: 2 },
  list: { minHeight: 60, paddingVertical: 8, flexDirection: "row", alignItems: "center", gap: 14 },
});
