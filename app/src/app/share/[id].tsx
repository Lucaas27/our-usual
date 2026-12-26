import { useLocalSearchParams, useRouter } from "expo-router";
import { Check, Clock, Globe, Lock, type LucideIcon, Plus, Users, X } from "lucide-react-native";
import { type ReactNode, useState } from "react";
import { Platform, Pressable, ScrollView, Share, StyleSheet, Switch, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AccountProblem, useProfile } from "../../account";
import {
  askToJoin,
  type Audience,
  deleteList,
  facePhoto,
  makeLink,
  type Member,
  newListId,
  peopleYouKnow,
  refreshLists,
  saveList,
  type SharedList,
  showMine,
  stopLinks,
  takeOut,
  useLists,
} from "../../lists";
import { countOf, listed, useEntries } from "../../places";
import { leaveBehind } from "../../safety";
import { useTheme } from "../../theme";
import { AboveKeyboard } from "../../ui/above-keyboard";
import { Button, RoundButton } from "../../ui/button";
import { useConfirm } from "../../ui/confirm";
import { Face } from "../../ui/face";
import { Field } from "../../ui/field";
import { useFreshLists } from "../../ui/fresh-lists";
import { ListsNeedAccount } from "../../ui/lists-need-account";
import { PersonLink } from "../../ui/person-link";
import { TextButton } from "../../ui/place-search";
import { ReportSheet } from "../../ui/report-sheet";
import { Text } from "../../ui/text";
import { useWork } from "../../ui/work";

/** Counting its owner, and those who haven't answered yet. The server decides. */
const mostPeople = 10;

/** Who is in a list and who can see it. `/share/new` makes one. */
export default function ShareScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  // Another list starts afresh, with nothing typed for the one before.
  return <ShareList key={id} id={id} />;
}

function ShareList({ id }: { id: string }) {
  const { colours } = useTheme();
  const me = useProfile()?.id;
  const { lists, asking, problem, refresh } = useFreshLists();
  // Stays while the screen closes, after the list has gone from the phone.
  const [leaving, setLeaving] = useState<SharedList>();
  const list = lists.find((one) => one.id === id) ?? leaving;

  if (!me) {
    return (
      <Page title={id === "new" ? "New list" : "Share a list"}>
        <ListsNeedAccount />
      </Page>
    );
  }
  if (id === "new") return <OwnList list={leaving} onLeaving={setLeaving} />;
  if (list) {
    return list.ownerId === me ? (
      <OwnList list={list} onLeaving={setLeaving} />
    ) : (
      <SomeoneElsesList list={list} me={me} onLeaving={setLeaving} />
    );
  }
  return (
    <Page title="Share a list">
      <Text accessibilityLiveRegion="polite" colour={colours.muted} style={styles.words}>
        {asking
          ? "Getting this list…"
          : (problem ??
            "You can’t open this list. It was deleted or made private, or you’re no longer in it.")}
      </Text>
      {!asking && problem ? <TextButton label="Try again" onPress={refresh} /> : null}
    </Page>
  );
}

function useClose() {
  const router = useRouter();
  return () => (router.canGoBack() ? router.back() : router.replace("/lists"));
}

function Page({
  title,
  problem,
  footer,
  children,
}: {
  title: string;
  problem?: string;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const close = useClose();
  // On iPhone the screen is a card that already starts below the status bar.
  const top = Platform.OS === "ios" ? 20 : insets.top + 12;
  return (
    <AboveKeyboard>
      <ScrollView
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 20, paddingTop: top, gap: 24 }}
      >
        <View style={styles.header}>
          <Text accessibilityRole="header" weight={600} size={28} style={{ flex: 1 }}>
            {title}
          </Text>
          <RoundButton label="Close" icon={X} onPress={close} />
        </View>
        {children}
      </ScrollView>
      <View style={{ gap: 10, paddingHorizontal: 20, paddingBottom: Math.max(insets.bottom, 20) }}>
        {/* Beside the button, because the page may be scrolled away from anything higher. */}
        {problem ? (
          <Text accessibilityRole="alert" weight={600} style={{ paddingTop: 10 }}>
            {problem}
          </Text>
        ) : null}
        {footer}
      </View>
    </AboveKeyboard>
  );
}

type Leaving = { onLeaving: (list: SharedList) => void };

function OwnList({ list: given, onLeaving }: { list?: SharedList } & Leaving) {
  const { colours } = useTheme();
  const router = useRouter();
  const close = useClose();
  const confirm = useConfirm();
  const { busy, problem, run } = useWork();
  // Once for each new list, so that trying again after a lost answer doesn't make two.
  const [id] = useState(() => given?.id ?? newListId());
  const { lists } = useLists();
  const diary = useEntries();
  // Inviting someone saves a new list, and this screen then goes on with it.
  const list = given ?? lists.find((one) => one.id === id);
  const [name, setName] = useState(given?.name ?? "");
  const [audience, setAudience] = useState<Audience>(given?.audience ?? "people");
  const others = list?.people.filter((person) => person.id !== list.ownerId) ?? [];

  const save = () =>
    run(async () => {
      if (name !== list?.name || audience !== list.audience) {
        await saveList({ id, name, audience });
      }
      close();
    });
  /** Going public shows everyone what is in the list, so it is always asked first. */
  const goesPublic = audience === "public" && list?.audience !== "public";
  const askToGoPublic = (then: () => void) => {
    const mine = diary.filter(({ visit }) => visit.lists.includes(id));
    const notes = mine.filter(({ visit }) => visit.note && visit.noteShared).length;
    const names = listed(others.filter(({ joined }) => joined).map((person) => person.name));
    confirm(
      `Make “${name.trim()}” public?`,
      [
        `Anyone in TasteDiary can find it by town, with your name, photo and ${
          mine.length > 0
            ? `the ${countOf(mine.length, "visit")} you put in it`
            : "the visits you put in it"
        }: places, scores, dates, dishes and photos. They can also comment and react.`,
        notes > 0
          ? `${notes === 1 ? "One has a note" : `${notes} have a note`} you share. Anyone could read ${notes === 1 ? "that" : "those"} too.`
          : "They could also read any note you share.",
        names && `${names} will be asked. Until they say yes, nothing of theirs shows.`,
      ]
        .filter(Boolean)
        .join("\n\n"),
      "Make it public",
      then,
    );
  };
  /** Invitations need a list that is saved, and open to others. */
  const invite = (work: (listName: string) => Promise<void>) =>
    name.trim() !== "" && goesPublic && (!list || list.audience === "me")
      ? askToGoPublic(() => inviteNow(work))
      : inviteNow(work);
  const inviteNow = (work: (listName: string) => Promise<void>) =>
    run(async () => {
      if (list && list.audience !== "me") return work(list.name);
      if (name.trim() === "") {
        throw new AccountProblem(
          "Give the list a name first, so people know what they’re joining.",
        );
      }
      await saveList({ id, name, audience });
      await work(name.trim());
    });
  const askToSave = () =>
    goesPublic
      ? askToGoPublic(save)
      : list && list.audience !== "me" && audience === "me" && (others.length > 0 || list.links)
        ? confirm(
            "Keep this list to yourself?",
            [
              "Nobody else can open it from now on.",
              others.length > 0 &&
                "You’ll see only what you put in it. Everyone stays in the list, and what they put in it comes back if you share it again. To take someone out for good, remove them instead.",
              "Any unused links stop working for good.",
            ]
              .filter(Boolean)
              .join(" "),
            "Only me",
            save,
          )
        : save();

  const askToDelete = (gone: SharedList) =>
    confirm(
      `Delete “${gone.name}”?`,
      others.length > 0
        ? "It goes for everyone in it, with its comments and reactions. The visits stay in the diaries they came from. This can’t be undone."
        : "The visits in it stay in your diary. This can’t be undone.",
      "Delete list",
      () =>
        run(async () => {
          onLeaving(gone);
          await deleteList(gone.id);
          router.dismissTo("/lists");
        }),
    );

  return (
    <Page
      title={list ? "Share a list" : "New list"}
      problem={problem}
      footer={
        <Button
          label={list ? "Save" : "Make the list"}
          disabled={busy || name.trim() === ""}
          onPress={askToSave}
          style={{ borderRadius: 18 }}
        />
      }
    >
      <Field
        label="Name"
        value={name}
        onChangeText={setName}
        maxLength={50}
        returnKeyType="done"
        autoFocus={!list}
      />
      <View accessibilityRole="radiogroup" style={{ gap: 10 }}>
        <Text accessibilityRole="header" weight={600} size={20}>
          Who can see it?
        </Text>
        <Choice
          icon={Lock}
          label="Only me"
          text="Nobody else can open it"
          isChosen={audience === "me"}
          onPress={() => setAudience("me")}
        />
        <Choice
          icon={Users}
          label="People I choose"
          text="They can review, comment and add places"
          isChosen={audience === "people"}
          onPress={() => setAudience("people")}
        />
        <Choice
          icon={Globe}
          label="Public"
          text="Anyone can look and comment. Only people you invite can add places."
          isChosen={audience === "public"}
          onPress={() => setAudience("public")}
        />
      </View>
      {audience === "me" ? null : (
        <People
          listId={id}
          others={others}
          links={list?.links ?? 0}
          isOpen={list !== undefined && list.audience !== "me"}
          busy={busy}
          run={run}
          invite={invite}
        />
      )}
      <Text size={15} colour={colours.muted} style={{ lineHeight: 22 }}>
        Nobody sees your prices or who you were with. They see a visit’s note only if you share it.
        {audience === "public" ? " On a public list, anyone can read a note you share." : ""}
      </Text>
      {list ? <Danger label="Delete list" busy={busy} onPress={() => askToDelete(list)} /> : null}
    </Page>
  );
}

/** The people in someone's own list, and the ways to ask more. */
function People({
  listId,
  others,
  links,
  isOpen,
  busy,
  run,
  invite,
}: {
  listId: string;
  others: Member[];
  /** How many nobody has used. */
  links: number;
  /** False until the list is saved as one that others can open. */
  isOpen: boolean;
  busy: boolean;
  run: ReturnType<typeof useWork>["run"];
  invite: (work: (listName: string) => Promise<void>) => void;
}) {
  const { colours } = useTheme();
  const confirm = useConfirm();
  const known = peopleYouKnow(listId);
  const isFull = others.length + 1 >= mostPeople;

  const askToRemove = ({ id, name, joined }: Member) =>
    confirm(
      joined ? `Remove ${name}?` : `Take back the invitation to ${name}?`,
      joined
        ? "They can’t open this list any more. Their visits and comments leave it, along with what others said about those visits. The visits stay in their diary. Any unused links to this list stop working too."
        : "They can’t join unless you ask them again. Any unused links to this list stop working too.",
      joined ? "Remove" : "Take back",
      () => run(() => takeOut(listId, id)),
    );
  const sendLink = () =>
    invite(async (listName) => {
      const link = await makeLink(listId);
      await Share.share({ message: `Join my list “${listName}” in TasteDiary: ${link}` });
      // For the number of unused links. The link is sent by now, so nothing may look as if it wasn't.
      await refreshLists().catch(() => undefined);
    });
  const askToStopLinks = () =>
    confirm(
      "Stop unused links?",
      "Nobody can join with them any more. Everyone who is in the list stays in it, and you can make new links.",
      "Stop links",
      () => run(() => stopLinks(listId)),
    );

  return (
    <>
      <View style={{ gap: 14 }}>
        <Text accessibilityRole="header" weight={600} size={20}>
          People in it
        </Text>
        {others.length === 0 ? <Text colour={colours.muted}>Only you so far.</Text> : null}
        {others.map((person) => (
          <PersonRow
            key={person.id}
            person={person}
            text={person.joined ? "Joined" : "Invited, hasn’t answered yet"}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Remove ${person.name}`}
              accessibilityState={{ disabled: busy }}
              disabled={busy}
              onPress={() => askToRemove(person)}
              style={styles.remove}
            >
              <Text weight={600} size={15} colour={colours.muted}>
                Remove
              </Text>
            </Pressable>
          </PersonRow>
        ))}
        {isFull ? (
          <Text colour={colours.muted} style={styles.words}>
            This list is full. It has room for ten people, counting you and anyone who hasn’t
            answered yet.
          </Text>
        ) : (
          <View>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: busy }}
              disabled={busy}
              onPress={sendLink}
              style={[styles.invite, { opacity: busy ? 0.5 : 1 }]}
            >
              <Plus size={20} color={colours.accent} strokeWidth={2.5} />
              <Text weight={600} colour={colours.accent} style={{ flexShrink: 1 }}>
                Invite someone with a link
              </Text>
            </Pressable>
            <Text size={15} colour={colours.muted} style={{ lineHeight: 22 }}>
              Each link lets one person in, once, within 14 days.
              {isOpen ? null : " Inviting someone saves the list."}
            </Text>
          </View>
        )}
        {links > 0 ? (
          <View>
            <Text size={15} colour={colours.muted} style={{ lineHeight: 22 }}>
              {countOf(links, "link hasn’t", "links haven’t")} been used yet.
            </Text>
            <Danger label="Stop unused links" busy={busy} onPress={askToStopLinks} />
          </View>
        ) : null}
      </View>
      {known.length > 0 && !isFull ? (
        <View style={{ gap: 14 }}>
          <Text accessibilityRole="header" weight={600} size={20}>
            People you know
          </Text>
          <View style={styles.known}>
            {known.map((person) => (
              <Pressable
                key={person.id}
                accessibilityRole="button"
                accessibilityLabel={`Invite ${person.name}`}
                accessibilityState={{ disabled: busy }}
                disabled={busy}
                onPress={() => invite(() => askToJoin(listId, person.id))}
                style={[styles.knownPerson, { opacity: busy ? 0.5 : 1 }]}
              >
                <View>
                  <Face name={person.name} photo={facePhoto(person)} size={56} />
                  <View
                    style={[
                      styles.badge,
                      { backgroundColor: colours.ink, borderColor: colours.background },
                    ]}
                  >
                    <Plus size={14} color={colours.background} strokeWidth={3} />
                  </View>
                </View>
                <Text size={15} numberOfLines={2} style={{ textAlign: "center" }}>
                  {person.name}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}
    </>
  );
}

/** Someone who was invited sees who else is in the list, and can leave. */
function SomeoneElsesList({ list, me, onLeaving }: { list: SharedList; me: string } & Leaving) {
  const { colours } = useTheme();
  const router = useRouter();
  const confirm = useConfirm();
  const { busy, problem, run } = useWork();
  const [isReporting, setIsReporting] = useState(false);
  const owner = list.people.find((person) => person.id === list.ownerId);
  const askToLeave = () =>
    confirm(
      `Leave “${list.name}”?`,
      "Your visits and comments leave the list too, along with what others said about those visits. The visits stay in your diary. To come back, you need a new invitation.",
      "Leave list",
      () =>
        run(async () => {
          onLeaving(list);
          await takeOut(list.id, me);
          router.dismissTo("/lists");
        }),
    );
  return (
    <Page title={list.name} problem={problem}>
      <View style={{ gap: 14 }}>
        <Text accessibilityRole="header" weight={600} size={20}>
          People in it
        </Text>
        {list.people.map((person) => (
          <PersonRow
            key={person.id}
            person={person.id === me ? { ...person, name: `${person.name} (you)` } : person}
            text={person.id === list.ownerId ? "Made this list" : "Joined"}
          />
        ))}
      </View>
      {list.audience === "public" ? (
        <View style={styles.shown}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text weight={600}>Show mine to everyone</Text>
            <Text size={15} colour={colours.muted}>
              {list.shown
                ? "This list is public. Anyone can see your name, photo, visits and comments in it."
                : "This list is public. Yours are hidden from anyone who isn’t in it."}
            </Text>
          </View>
          <Switch
            accessibilityLabel="Show mine to everyone"
            value={list.shown === true}
            disabled={busy}
            onValueChange={(shown) => run(() => showMine(list.id, shown))}
            trackColor={{ true: colours.accent }}
          />
        </View>
      ) : null}
      <Text size={15} colour={colours.muted} style={{ lineHeight: 22 }}>
        They see the visits you put in this list, but never your prices or who you were with. They
        see a visit’s note only if you share it.
      </Text>
      <View>
        <TextButton label="Report this list’s name" onPress={() => setIsReporting(true)} />
        <Danger label="Leave list" busy={busy} onPress={askToLeave} />
      </View>
      {isReporting ? (
        <ReportSheet
          title={`Report “${list.name}”`}
          name={owner?.name ?? "Someone"}
          what={{ personId: list.ownerId, listId: list.id }}
          onClose={() => setIsReporting(false)}
          onSent={(isBlocked) => {
            setIsReporting(false);
            if (!isBlocked) return;
            // Blocking its owner took this person out of the list.
            onLeaving(list);
            run(async () => {
              await leaveBehind(list.ownerId);
              router.dismissTo("/lists");
            });
          }}
        />
      ) : null}
    </Page>
  );
}

function PersonRow({
  person,
  text,
  children,
}: {
  person: Member;
  text: string;
  children?: ReactNode;
}) {
  const { colours } = useTheme();
  return (
    <View style={styles.person}>
      <PersonLink
        personId={person.id}
        label={`${person.name}, ${text}`}
        // Someone who hasn't answered yet hasn't shared anything.
        isOff={!person.joined}
        isOnSheet
      >
        <Face name={person.name} photo={facePhoto(person)} size={44} />
        <View style={{ flex: 1, gap: 1 }}>
          <Text weight={600}>{person.name}</Text>
          <View style={{ flexDirection: "row", gap: 6 }}>
            {person.joined ? null : (
              <Clock size={15} color={colours.muted} style={{ marginTop: 2 }} />
            )}
            <Text size={15} colour={colours.muted} style={{ flexShrink: 1 }}>
              {text}
            </Text>
          </View>
        </View>
      </PersonLink>
      {children}
    </View>
  );
}

function Choice({
  icon: Icon,
  label,
  text,
  isChosen,
  onPress,
}: {
  icon: LucideIcon;
  label: string;
  text: string;
  isChosen: boolean;
  onPress: () => void;
}) {
  const { colours } = useTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={`${label}. ${text}`}
      accessibilityState={{ checked: isChosen }}
      onPress={onPress}
      style={[
        styles.choice,
        { backgroundColor: colours.card, borderColor: isChosen ? colours.accent : colours.card },
      ]}
    >
      <Icon size={22} color={isChosen ? colours.accent : colours.muted} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text weight={600}>{label}</Text>
        <Text size={15} colour={colours.muted}>
          {text}
        </Text>
      </View>
      {isChosen ? <Check size={20} color={colours.accent} strokeWidth={2.5} /> : null}
    </Pressable>
  );
}

function Danger({ label, busy, onPress }: { label: string; busy: boolean; onPress: () => void }) {
  const { colours } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: busy }}
      disabled={busy}
      onPress={onPress}
      style={[styles.danger, { opacity: busy ? 0.5 : 1 }]}
    >
      <Text weight={600} colour={colours.danger}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  words: { lineHeight: 24 },
  choice: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    minHeight: 72,
    paddingVertical: 14,
    paddingHorizontal: 18,
    borderRadius: 20,
    borderWidth: 2,
  },
  person: { flexDirection: "row", alignItems: "center", gap: 12 },
  remove: { minHeight: 44, justifyContent: "center", paddingLeft: 12 },
  invite: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 10 },
  shown: { flexDirection: "row", alignItems: "center", gap: 14 },
  known: { flexDirection: "row", flexWrap: "wrap", gap: 16 },
  knownPerson: { width: 76, alignItems: "center", gap: 8 },
  badge: {
    position: "absolute",
    right: -5,
    bottom: -3,
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  danger: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
});
