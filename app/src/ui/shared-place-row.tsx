import { type Href, useRouter } from "expo-router";
import { MessageCircle } from "lucide-react-native";
import { memo } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import {
  cupsOf,
  entriesOf,
  entryToFollow,
  interestLine,
  type Group,
  namesOf,
  type SharedPlace,
  shotsOf,
} from "../list-places";
import { capital, countOf, dateName } from "../places";
import { useTheme } from "../theme";
import { Drawing } from "./drawing";
import { StarButton, useInterested } from "./interested";
import { FaceStack } from "./member-face";
import { MyCup, myScoreLabel, OtherCup, otherScoreLabel } from "./score-pair";
import { SharedPhoto } from "./shared-photo";
import { Text } from "./text";

export const sharedPlaceLink = (listId: string, { key }: SharedPlace): Href => ({
  pathname: "/list/[id]/place/[key]",
  params: { id: listId, key },
});

/** Starts a visit to a place that someone else put in the list. */
export function beenTooLink({ listId, me }: Group, place: SharedPlace): Href {
  const { personId, id } = entryToFollow(place, me);
  return { pathname: "/log", params: { listId, from: personId, entry: id } };
}

const cup = 44;

/** One place in a shared list. Drawn again only when it changes, so that a long list scrolls well. */
export const SharedPlaceRow = memo(function SharedPlaceRow({
  group,
  place,
}: {
  group: Group;
  place: SharedPlace;
}) {
  // Big letters need the room more than the picture does.
  const isBigText = useWindowDimensions().fontScale > 1.2;
  const picture = isBigText ? styles.smallPicture : styles.picture;
  const { colours } = useTheme();
  const router = useRouter();
  const { visits, wants } = place;
  const { name, kind, address } = place.place;
  const { mine, other } = cupsOf(place, group.me);
  const isWant = visits.length === 0;
  const canAdd = !isWant && mine === undefined;
  const comments = entriesOf(place).reduce((sum, entry) => sum + entry.comments.length, 0);
  const [last] = visits;
  const about = [
    last ? `${kind}, ${dateName(last.visit.visitedOn, "short")}` : kind,
    place.sharesName ? (address ?? "No address") : undefined,
  ].filter((line) => line !== undefined);
  const who = wants.map(({ personId }) => personId);
  const wish =
    who.length > 0
      ? capital(
          `${namesOf(group, who)} ${who.length === 1 && who[0] !== group.me ? "wants" : "want"} to try it`,
        )
      : undefined;
  // Somewhere that someone has been is past deciding on.
  const canDecide = isWant && group.isTogether === true;
  const interest = useInterested(group, place);
  const interested = canDecide ? interestLine(group, interest.who) : undefined;
  const open = () => router.push(sharedPlaceLink(group.listId, place));
  const add = () => router.push(beenTooLink(group, place));
  const label = [
    name,
    ...about,
    wish,
    interested,
    comments > 0 && countOf(comments, "comment"),
    mine !== undefined && myScoreLabel(mine),
    other && otherScoreLabel(group, other),
  ]
    .filter(Boolean)
    .join(", ");
  const amber = other ? <OtherCup group={group} other={other} size={cup} /> : null;
  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={open}
        style={styles.open}
      >
        <SharedPhoto
          group={group}
          shots={shotsOf(place)}
          fallback={<Drawing kind={kind} style={picture} />}
          style={picture}
        />
        <View style={{ flex: 1, gap: 3 }}>
          <Text weight={600} size={18}>
            {name}
          </Text>
          {about.map((line) => (
            <Text key={line} size={15} colour={colours.muted}>
              {line}
            </Text>
          ))}
          {wish ? (
            <Text size={15} colour={colours.muted}>
              {wish}
            </Text>
          ) : null}
          {interested ? (
            <Text weight={600} size={15}>
              {interested}
            </Text>
          ) : null}
          {canDecide && interest.problem ? (
            <Text accessibilityRole="alert" size={15}>
              {interest.problem}
            </Text>
          ) : null}
          {comments > 0 ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <MessageCircle size={14} color={colours.muted} />
              <Text size={15} colour={colours.muted} style={{ flexShrink: 1 }}>
                {countOf(comments, "comment")}
              </Text>
            </View>
          ) : null}
          {canAdd ? (
            // Screen readers find the same thing on the cup.
            <Text weight={600} size={15} colour={colours.accent} onPress={add} suppressHighlighting>
              I’ve been too
            </Text>
          ) : null}
        </View>
        {canDecide ? null : isWant ? (
          <FaceStack group={group} ids={who} size={30} edge={colours.background} />
        ) : canAdd ? null : (
          <View style={styles.cups}>
            <MyCup group={group} score={mine} size={cup} onAdd={add} addLabel="" />
            {amber}
          </View>
        )}
      </Pressable>
      {canDecide ? <StarButton name={name} isOn={interest.isOn} onPress={interest.toggle} /> : null}
      {canAdd ? (
        <View style={styles.cups}>
          <MyCup group={group} size={cup} onAdd={add} addLabel={`I’ve been too, ${name}`} />
          {/* Opens the place like the rest of the row, which has already said this score. */}
          <Pressable
            accessible={false}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            onPress={open}
          >
            {amber}
          </Pressable>
        </View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 20,
    marginBottom: 22,
  },
  open: { flex: 1, flexDirection: "row", alignItems: "center", gap: 14 },
  picture: { width: 76, height: 76, borderRadius: 18 },
  smallPicture: { width: 48, height: 48, borderRadius: 14 },
  cups: { flexDirection: "row", gap: 6 },
});
