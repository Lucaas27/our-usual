import { useLocalSearchParams, useRouter } from "expo-router";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import {
  closeEnough,
  closestTo,
  compareTastes,
  fewestShared,
  lovedFrom,
} from "../../../compare-tastes";
import { type Group, nameOf, type SharedPlace } from "../../../list-places";
import { countOf } from "../../../places";
import { useTheme } from "../../../theme";
import { Choices } from "../../../ui/choices";
import { ListNotice } from "../../../ui/list-notice";
import { MemberFace } from "../../../ui/member-face";
import { MyCup, myScoreLabel, OtherCup, otherScoreLabel } from "../../../ui/score-pair";
import { SettingsPage } from "../../../ui/settings-page";
import { useSharedList } from "../../../ui/shared-list";
import { sharedPlaceLink } from "../../../ui/shared-place-row";
import { Text } from "../../../ui/text";
import { WantToTry } from "../../../ui/want-to-try";

const cup = 44;

/** How this person's scores in a list compare with those of someone else in it. */
export default function CompareScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { content, places, group, problem, isGone, refresh } = useSharedList(id);
  const { colours } = useTheme();
  const router = useRouter();
  const [chosen, setChosen] = useState<string>();
  const { me, people, isTogether } = group;
  const others = useMemo(
    () => (isTogether ? people.map((one) => one.id).filter((one) => one !== me) : []),
    [isTogether, people, me],
  );
  const start = useMemo(() => me && closestTo(places, me, others), [places, me, others]);
  // They may have left since.
  const them = chosen && others.includes(chosen) ? chosen : start;

  // The list itself says that it's gone.
  useEffect(() => {
    if (isGone) router.dismissTo({ pathname: "/list/[id]", params: { id } });
  }, [isGone, router, id]);

  return (
    <SettingsPage
      title="How your tastes compare"
      onBack={() =>
        router.canGoBack()
          ? router.back()
          : router.replace({ pathname: "/list/[id]", params: { id } })
      }
    >
      {problem ? (
        <View style={styles.wide}>
          <ListNotice problem={problem} asOf={group.asOf} onRetry={() => void refresh()} />
        </View>
      ) : null}
      {others.length > 1 && them ? (
        <Choices
          choices={others.map((one) => ({
            key: one,
            label: nameOf(group, one),
            picture: <MemberFace group={group} personId={one} size={26} />,
          }))}
          chosen={them}
          onChoose={setChosen}
          style={styles.wide}
        />
      ) : null}
      {!content ? (
        problem || isGone ? null : (
          <ActivityIndicator accessibilityLabel="Opening the list" color={colours.muted} />
        )
      ) : me && them ? (
        <Compared group={group} places={places} me={me} them={them} />
      ) : (
        <Text colour={colours.muted}>There’s nobody else in this list to compare with.</Text>
      )}
    </SettingsPage>
  );
}

function Compared({
  group,
  places,
  me,
  them,
}: {
  group: Group;
  places: SharedPlace[];
  me: string;
  them: string;
}) {
  const { colours } = useTheme();
  const { shared, agreed, disagreements, loved } = useMemo(
    () => compareTastes(places, me, them),
    [places, me, them],
  );
  const name = nameOf(group, them);
  const isEnough = shared >= fewestShared;
  return (
    <>
      <View accessible style={[styles.card, { backgroundColor: colours.card }]}>
        <View style={styles.faces}>
          <MemberFace group={group} personId={me} size={40} />
          <MemberFace group={group} personId={them} size={40} />
        </View>
        <Text weight={600} size={22}>
          {isEnough
            ? `You and ${name} agree on ${agreed} of ${countOf(shared, "place")}`
            : "Not enough places yet"}
        </Text>
        <Text size={15} colour={colours.muted}>
          {isEnough
            ? `You agree when your scores are no more than ${countOf(closeEnough, "point")} apart. This counts only places you’ve both reviewed in this list.`
            : `You and ${name} have both reviewed ${shared === 0 ? "no places" : countOf(shared, "place")} in this list. You need at least ${fewestShared} to compare.`}
        </Text>
      </View>
      {isEnough ? (
        <Section title="Biggest disagreements">
          {disagreements.length === 0 ? (
            <Text colour={colours.muted}>None. You agree on every place.</Text>
          ) : (
            disagreements.map(({ place, mine, theirs }) => (
              <Row
                key={place.key}
                group={group}
                place={place}
                label={[
                  myScoreLabel(mine),
                  otherScoreLabel(group, { personId: them, score: theirs }),
                ].join(", ")}
              >
                <MyCup group={group} score={mine} size={cup} onAdd={() => undefined} addLabel="" />
                <OtherCup group={group} other={{ personId: them, score: theirs }} size={cup} />
              </Row>
            ))
          )}
        </Section>
      ) : null}
      <Section
        title={`Places ${name} loved that you haven’t tried`}
        about={
          loved.length > 0
            ? `${name} scored these ${lovedFrom} or more, and you haven’t reviewed them in this list.`
            : undefined
        }
      >
        {loved.length === 0 ? (
          <Text colour={colours.muted}>None at the moment.</Text>
        ) : (
          loved.map(({ place, theirs }) => (
            <View key={place.key}>
              <Row
                group={group}
                place={place}
                label={otherScoreLabel(group, { personId: them, score: theirs })}
              >
                <OtherCup group={group} other={{ personId: them, score: theirs }} size={cup} />
              </Row>
              <WantToTry place={place.place} />
            </View>
          ))
        )}
      </Section>
    </>
  );
}

function Section({
  title,
  about,
  children,
}: {
  title: string;
  about?: string;
  children: ReactNode;
}) {
  const { colours } = useTheme();
  return (
    <View style={{ gap: 14, marginTop: 12 }}>
      <View style={{ gap: 4 }}>
        <Text accessibilityRole="header" weight={600} size={20}>
          {title}
        </Text>
        {about ? (
          <Text size={15} colour={colours.muted}>
            {about}
          </Text>
        ) : null}
      </View>
      {children}
    </View>
  );
}

/** A place with its scores, which opens it in the list. */
function Row({
  group,
  place,
  label,
  children,
}: {
  group: Group;
  place: SharedPlace;
  /** The scores in words. */
  label: string;
  children: ReactNode;
}) {
  const { colours } = useTheme();
  const router = useRouter();
  const { name, kind, address } = place.place;
  const about = [kind, place.sharesName ? address : undefined].filter(Boolean).join(", ");
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[name, about, label].join(", ")}
      onPress={() => router.push(sharedPlaceLink(group.listId, place))}
      style={styles.row}
    >
      <View style={{ flex: 1, gap: 3 }}>
        <Text weight={600} size={18}>
          {name}
        </Text>
        <Text size={15} colour={colours.muted}>
          {about}
        </Text>
      </View>
      <View style={styles.cups}>{children}</View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // Its own parts keep the page's margin, so that a row of people can scroll to the edge.
  wide: { marginHorizontal: -20 },
  card: { gap: 10, padding: 18, borderRadius: 22 },
  faces: { flexDirection: "row", gap: 8 },
  row: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: 12 },
  cups: { flexDirection: "row", gap: 6 },
});
