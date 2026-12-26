import { useRouter } from "expo-router";
import { ChevronDown, ChevronUp, MessageCircle, Pencil, Trash2, X } from "lucide-react-native";
import { useState } from "react";
import { Alert, Pressable, StyleSheet, View } from "react-native";
import { type Group, nameOf, namesOf } from "../list-places";
import {
  deleteComment,
  react,
  type Reaction,
  reactions,
  refreshListContent,
  type SharedEntry,
  takeOutEntry,
} from "../lists";
import { capital, countOf, dateName, today } from "../places";
import { leaveBehind, type Reported } from "../safety";
import { useTheme } from "../theme";
import { Dots } from "./dots";
import { HiddenPhoto } from "./hidden-photo";
import { MemberFace } from "./member-face";
import { PersonLink } from "./person-link";
import { ReportSheet } from "./report-sheet";
import { waitFrom } from "./photos-wait";
import { ScoreCup } from "./score-cup";
import { myScoreLabel, otherScoreLabel } from "./score-pair";
import { PhotoViewer } from "./photo-viewer";
import { SharedPhoto, type Shot } from "./shared-photo";
import { Text } from "./text";
import { useWork } from "./work";

/** What each reaction is called by screen readers. */
const reactionNames: Record<Reaction, string> = {
  yum: "Yum",
  fire: "Fire",
  laugh: "Laugh",
  eyes: "Eyes",
};

/** One person's visit, or their wish to go. A tap on it shows or hides what everyone said about it. */
export function SharedReview({
  group,
  entry,
  isOpen,
  onToggle,
  onComment,
  onTakenOut,
}: {
  group: Group;
  entry: SharedEntry;
  isOpen: boolean;
  onToggle: () => void;
  onComment: () => void;
  onTakenOut: () => void;
}) {
  const { colours } = useTheme();
  const router = useRouter();
  const [opened, setOpened] = useState<Shot>();
  const [reporting, setReporting] = useState<{ title: string; name: string; what: Reported }>();
  const { busy, problem, run } = useWork();
  const { listId, me, ownerId, isPublic } = group;
  const { personId, visit } = entry;
  const isMine = personId === me;
  const isOwner = me !== undefined && me === ownerId;
  const name = nameOf(group, personId);
  const at = { listId, personId, id: entry.id };
  const day = visit && dateName(visit.visitedOn, "short");
  const about = visit
    ? [
        capital(day ?? ""),
        ...visit.dishes,
        visit.wouldGoBack === undefined
          ? undefined
          : visit.wouldGoBack
            ? "would go back"
            : "wouldn’t go back",
      ]
        .filter(Boolean)
        .join(", ")
    : `${isMine ? "Want" : "Wants"} to try it`;
  const wait = waitFrom(entry.photosWait);
  const comments = entry.comments.length;
  const scoreLabel = !visit
    ? undefined
    : isMine
      ? myScoreLabel(visit.score)
      : otherScoreLabel(group, { personId, score: visit.score });

  /** The server leaves out what they reported, and everything from someone they blocked. */
  const afterReport = (isBlocked: boolean) => {
    const from = reporting?.what.personId;
    setReporting(undefined);
    run(async () => {
      if (isBlocked && from) await leaveBehind(from);
      try {
        if (group.reload) await group.reload();
        else await refreshListContent(listId);
      } finally {
        // Goes back if nothing is left, or if the whole list was theirs.
        onTakenOut();
      }
    });
  };

  const takeOut = () =>
    Alert.alert(
      "Remove this from the list?",
      `It stays in ${name}’s diary, but nobody will see it here again. Its comments go too. This can’t be undone.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Remove",
          style: "destructive",
          onPress: () =>
            run(async () => {
              await takeOutEntry(at);
              onTakenOut();
            }),
        },
      ],
    );

  return (
    <>
      {/* Screen readers have the button with the number of comments for this. */}
      <Pressable
        accessible={false}
        disabled={comments === 0}
        onPress={onToggle}
        style={[styles.review, { borderColor: colours.saucer }]}
      >
        <View style={styles.head}>
          <PersonLink personId={personId} label={`${name}, ${about}`}>
            <MemberFace group={group} personId={personId} size={42} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text weight={600} size={17}>
                {name}
              </Text>
              <Text size={15} colour={colours.muted}>
                {about}
              </Text>
            </View>
          </PersonLink>
          {!visit ? null : group.people.length > 2 ? (
            <Text weight={600} size={20} accessibilityLabel={scoreLabel}>
              {visit.score}
            </Text>
          ) : (
            <ScoreCup
              score={visit.score}
              size={46}
              tone={isMine ? "accent" : "highlight"}
              label={scoreLabel}
            />
          )}
        </View>
        {visit?.note ? <Text>{visit.note}</Text> : null}
        {visit && visit.photos.length > 0 ? (
          <View style={styles.photos}>
            {visit.photos.map((photo, index) => (
              <SharedPhoto
                key={photo}
                group={group}
                shots={[{ personId, id: entry.id, photo }]}
                label={`Photo ${index + 1} from ${isMine ? "your" : `${name}’s`} visit`}
                onPress={setOpened}
                style={styles.photo}
              />
            ))}
          </View>
        ) : null}
        {(isMine && visit ? (entry.hiddenPhotos ?? []) : []).map((hidden) => (
          <HiddenPhoto key={hidden.id} hidden={hidden}>
            {/* With several, which one it is about. */}
            {visit && visit.photos.length > 1 ? (
              <SharedPhoto
                group={group}
                shots={[{ personId, id: entry.id, photo: hidden.photo }]}
                label={`Photo ${visit.photos.indexOf(hidden.photo) + 1}`}
                style={styles.hidden}
              />
            ) : null}
          </HiddenPhoto>
        ))}
        {isMine && visit && visit.photos.length > 0 && wait ? (
          <Text size={15} colour={colours.muted}>
            {wait.why === "new"
              ? `Your account is new, so only people in this list see these photos until ${wait.day}.`
              : "This visit was reported, so only people in this list see its photos until we’ve looked at it."}
          </Text>
        ) : null}
        {opened && visit ? (
          <PhotoViewer
            group={group}
            shots={visit.photos.map((photo) => ({ personId, id: entry.id, photo }))}
            first={opened}
            title={entry.place.name}
            captionOf={() => `${name}, ${dateName(visit.visitedOn)}`}
            onClose={() => setOpened(undefined)}
          />
        ) : null}
        <Reactions group={group} entry={entry} />
        <View style={styles.actions}>
          {comments > 0 ? (
            <Action
              icon={isOpen ? ChevronUp : ChevronDown}
              text={countOf(comments, "comment")}
              label={`${countOf(comments, "comment")} on ${isMine ? "your" : `${name}’s`} ${visit ? `visit, ${day}` : "wish to go"}`}
              isOpen={isOpen}
              onPress={onToggle}
            />
          ) : null}
          <Action
            icon={MessageCircle}
            text="Comment"
            label={isMine ? "Comment on your own" : `Comment to ${name}`}
            onPress={onComment}
          />
          {isMine && visit ? (
            <Action
              icon={Pencil}
              text="Edit"
              label={`Edit your visit, ${day}`}
              onPress={() => router.push({ pathname: "/visit/[id]", params: { id: entry.id } })}
            />
          ) : null}
          {isOwner && !isMine && !isPublic ? (
            <Action
              icon={X}
              text="Remove"
              label={`Remove ${name}’s from the list`}
              disabled={busy}
              onPress={takeOut}
            />
          ) : null}
          {isMine ? null : (
            <View style={styles.dots}>
              <Dots
                label={`More about ${name}’s ${visit ? `visit, ${day}` : "wish to go"}`}
                choices={[
                  {
                    text: visit ? "Report this visit" : "Report this place to try",
                    onPress: () =>
                      setReporting({
                        title: visit ? `Report ${name}’s visit` : `Report what ${name} added`,
                        name,
                        what: { personId, listId, entryId: entry.id },
                      }),
                  },
                ]}
              />
            </View>
          )}
        </View>
        {problem ? (
          <Text accessibilityRole="alert" size={15}>
            {problem}
          </Text>
        ) : null}
        {(isOpen ? entry.comments : []).map((comment) => (
          <Comment
            key={comment.id}
            group={group}
            comment={comment}
            disabled={busy}
            onReport={() => {
              const from = nameOf(group, comment.personId);
              setReporting({
                title: `Report ${from}’s comment`,
                name: from,
                what: {
                  personId: comment.personId,
                  listId,
                  entryId: entry.id,
                  commentId: comment.id,
                },
              });
            }}
            onDelete={
              comment.personId === me || isOwner
                ? () =>
                    run(async () => {
                      await deleteComment(listId, comment.id, group);
                      await group.reload?.();
                    })
                : undefined
            }
          />
        ))}
      </Pressable>
      {reporting ? (
        <ReportSheet {...reporting} onClose={() => setReporting(undefined)} onSent={afterReport} />
      ) : null}
    </>
  );
}

function Action({
  icon: Icon,
  text,
  label,
  disabled = false,
  isOpen,
  onPress,
}: {
  icon: typeof Pencil;
  text: string;
  label: string;
  disabled?: boolean;
  /** For one that shows and hides something. */
  isOpen?: boolean;
  onPress: () => void;
}) {
  const { colours } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, expanded: isOpen }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.action, { opacity: disabled ? 0.5 : 1 }]}
    >
      <Icon size={17} color={colours.muted} />
      <Text size={15} weight={600} colour={colours.muted}>
        {text}
      </Text>
    </Pressable>
  );
}

/** All four, always in the same place, so that one tap adds or takes back yours. */
function Reactions({ group, entry }: { group: Group; entry: SharedEntry }) {
  const { colours } = useTheme();
  const { problem, run } = useWork();
  // Shown at once, while the server hears of it.
  const [pending, setPending] = useState<{ reaction: Reaction; isOn: boolean }>();
  const { listId, me } = group;
  const toggle = (reaction: Reaction, isOn: boolean) =>
    run(async () => {
      setPending({ reaction, isOn });
      try {
        await react({ listId, personId: entry.personId, id: entry.id }, reaction, isOn, group);
        await group.reload?.();
      } finally {
        setPending(undefined);
      }
    });
  return (
    <>
      <View style={styles.reactions}>
        {(Object.keys(reactions) as Reaction[]).map((reaction) => {
          const others = entry.reactions
            .filter((one) => one.reaction === reaction && one.personId !== me)
            .map(({ personId }) => personId);
          const isOn =
            pending?.reaction === reaction
              ? pending.isOn
              : entry.reactions.some((one) => one.reaction === reaction && one.personId === me);
          const who = isOn && me ? [...others, me] : others;
          const [first] = who;
          return (
            <Pressable
              key={reaction}
              accessibilityRole="button"
              accessibilityLabel={[
                reactionNames[reaction],
                who.length > 0 && `${who.length} from ${namesOf(group, who)}`,
              ]
                .filter(Boolean)
                .join(", ")}
              accessibilityState={{ selected: isOn }}
              onPress={() => toggle(reaction, !isOn)}
              style={[
                styles.reaction,
                {
                  backgroundColor: isOn ? colours.saucer : colours.card,
                  borderColor: isOn ? colours.accent : colours.card,
                },
              ]}
            >
              <Text size={16}>{reactions[reaction]}</Text>
              {first ? (
                <Text size={15} weight={600} numberOfLines={1} style={{ flexShrink: 1 }}>
                  {who.length > 1 ? who.length : nameOf(group, first)}
                </Text>
              ) : null}
            </Pressable>
          );
        })}
      </View>
      {problem ? (
        <Text accessibilityRole="alert" size={15}>
          {problem}
        </Text>
      ) : null}
    </>
  );
}

function Comment({
  group,
  comment: { personId, words, at },
  disabled,
  onDelete,
  onReport,
}: {
  group: Group;
  comment: SharedEntry["comments"][number];
  disabled: boolean;
  onDelete?: () => void;
  onReport: () => void;
}) {
  const { colours } = useTheme();
  const name = nameOf(group, personId);
  const { short, long } = ago(at);
  const confirm = () =>
    Alert.alert("Delete this comment?", "It can’t be brought back.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: onDelete },
    ]);
  return (
    <View style={{ flexDirection: "row", gap: 10 }}>
      <MemberFace group={group} personId={personId} size={30} />
      <View
        accessible
        accessibilityLabel={`${name}, ${long}, ${words}`}
        style={{ flex: 1, gap: 2 }}
      >
        <Text weight={600} size={15}>
          {name}{" "}
          <Text size={14} colour={colours.muted}>
            {short}
          </Text>
        </Text>
        <Text>{words}</Text>
      </View>
      {personId !== group.me ? (
        <View style={styles.beside}>
          <Dots
            label={`More about ${name}’s comment, ${words}`}
            disabled={disabled}
            choices={[
              { text: "Report this comment", onPress: onReport },
              ...(onDelete
                ? [{ text: "Delete this comment", isDestructive: true, onPress: confirm }]
                : []),
            ]}
          />
        </View>
      ) : onDelete ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Delete your comment, ${words}`}
          accessibilityState={{ disabled }}
          disabled={disabled}
          onPress={confirm}
          style={[styles.delete, { opacity: disabled ? 0.5 : 1 }]}
        >
          <Trash2 size={17} color={colours.muted} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** "2 h" on screen and "2 hours ago" out loud. After a week, the day it was. */
function ago(at: number) {
  // Another clock may be a little ahead of this one.
  const minutes = Math.max(0, Math.floor((Date.now() / 1000 - at) / 60));
  if (minutes < 1) return { short: "now", long: "just now" };
  const [count, unit] =
    minutes < 60
      ? [minutes, "minute"]
      : minutes < 60 * 24
        ? [Math.floor(minutes / 60), "hour"]
        : [Math.floor(minutes / 60 / 24), "day"];
  if (unit === "day" && count > 7) {
    const day = dateName(today(new Date(at * 1000)), "short");
    return { short: day, long: day };
  }
  return {
    short: `${count} ${unit === "minute" ? "min" : unit.charAt(0)}`,
    long: `${countOf(count, unit)} ago`,
  };
}

const styles = StyleSheet.create({
  review: { gap: 12, paddingVertical: 20, marginHorizontal: 20, borderTopWidth: 1 },
  head: { flexDirection: "row", alignItems: "center", gap: 12 },
  photos: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  // Up to three in a row, sharing the width.
  photo: { flexGrow: 1, flexBasis: "30%", height: 116, borderRadius: 16 },
  hidden: { width: 64, height: 64, borderRadius: 12 },
  reactions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  reaction: {
    minHeight: 44,
    minWidth: 50,
    maxWidth: "100%",
    paddingHorizontal: 13,
    borderRadius: 22,
    borderWidth: 2,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  actions: { flexDirection: "row", flexWrap: "wrap", columnGap: 20, marginVertical: -6 },
  action: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 6 },
  // To the right edge, whatever else is in the row.
  dots: { marginLeft: "auto", marginRight: -12 },
  beside: { marginTop: -8, marginRight: -12 },
  delete: { width: 44, height: 44, marginTop: -8, marginRight: -12, padding: 13 },
});
