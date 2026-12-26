import { Link, useRouter } from "expo-router";
import { Heart, type LucideIcon, Plus, Repeat2, Soup, UsersRound } from "lucide-react-native";
import { type ReactNode, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { capital, countOf, type Entry, kindWords, today, useEntries } from "../../places";
import {
  enoughVisits,
  firstPeriod,
  type LovedDish,
  type Period,
  type Taste,
  tasteOf,
  yearsOf,
} from "../../taste";
import { useTheme } from "../../theme";
import { Button } from "../../ui/button";
import { Drawing } from "../../ui/drawing";
import { kindIcons } from "../../ui/kind-pill";
import { Photo } from "../../ui/photo";
import {
  PictureTitle,
  RimWithSeat,
  Saucers,
  SideFact,
  StatusBarOverPicture,
  usePastPicture,
} from "../../ui/rim";
import { ScoreCup } from "../../ui/score-cup";
import { Text } from "../../ui/text";
import { WhereBeen } from "../../ui/where-been";
import { YearInMeals } from "../../ui/year-in-meals";

/** What the diary says about you. Only you see it, and the phone works it out by itself. */
export default function TasteScreen() {
  const { colours } = useTheme();
  const insets = useSafeAreaInsets();
  const height = insets.top + 171;
  const { isPast, onScroll } = usePastPicture(height);
  const entries = useEntries();
  return (
    <View style={{ flex: 1, backgroundColor: colours.background }}>
      <StatusBarOverPicture isPast={isPast} />
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        onScroll={onScroll}
        scrollEventThrottle={32}
        contentContainerStyle={{ paddingBottom: 40 }}
      >
        {entries.length < enoughVisits ? (
          <TooSoon visits={entries.length} height={height} />
        ) : (
          <YourTaste entries={entries} height={height} />
        )}
      </ScrollView>
      {isPast ? (
        <View
          pointerEvents="none"
          style={[styles.clock, { height: insets.top, backgroundColor: colours.background }]}
        />
      ) : null}
    </View>
  );
}

/** In large text, how often goes below a name, which would otherwise break inside a word. */
const useBigText = () => useWindowDimensions().fontScale > 1.2;

const words = ["No", "One", "Two", "Three", "Four", "Five"];

function TooSoon({ visits, height }: { visits: number; height: number }) {
  const { colours } = useTheme();
  const router = useRouter();
  const left = enoughVisits - visits;
  return (
    <>
      <RimWithSeat
        height={height}
        picture={<Saucers />}
        seat={
          <View style={[styles.soup, { backgroundColor: colours.accent }]}>
            <Soup size={36} color={colours.onAccent} />
          </View>
        }
      >
        <PictureTitle
          title="Your taste"
          text={visits === 0 ? "No visits yet" : `${countOf(visits, "visit")} so far`}
        />
      </RimWithSeat>
      <View style={styles.soon}>
        <Text accessibilityRole="header" weight={600} size={20} style={{ textAlign: "center" }}>
          {visits === 0
            ? "Five visits to go"
            : `${words[left]} more visit${left === 1 ? "" : "s"} to go`}
        </Text>
        <Text colour={colours.muted} style={{ textAlign: "center", lineHeight: 24 }}>
          Then you’ll see the dishes you love, where you keep going back, and your year in meals.
        </Text>
        <Button
          label="Log a visit"
          icon={Plus}
          onPress={() => router.push("/log")}
          style={{ marginTop: 10, borderRadius: 18 }}
        />
      </View>
    </>
  );
}

function YourTaste({ entries, height }: { entries: Entry[]; height: number }) {
  const [picked, setPicked] = useState<Period>();
  const years = useMemo(() => yearsOf(entries), [entries]);
  // A year whose last visit was just deleted is gone.
  const period =
    picked === "all" || (picked && years.includes(picked)) ? picked : firstPeriod(entries);
  const now = today();
  const taste = useMemo(() => tasteOf(entries, period, now), [entries, period, now]);
  return (
    <>
      <RimWithSeat
        height={height}
        picture={<Saucers />}
        seat={<ScoreCup score={taste.average} size={92} />}
        left={<SideFact label="Visits" value={String(taste.visits)} />}
        right={
          <SideFact
            end
            label={period === "all" ? "Places" : "New places"}
            value={String(taste.newPlaces)}
          />
        }
      >
        <PictureTitle title="Your taste" text={`You give ${taste.average} on average`} />
      </RimWithSeat>
      {/* With only one year, all time would say the same. */}
      {years.length > 1 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.periods}
        >
          {[...years, "all"].map((option) => (
            <PeriodButton
              key={option}
              label={option === "all" ? "All time" : option}
              selected={option === period}
              onPress={() => setPicked(option)}
            />
          ))}
        </ScrollView>
      ) : null}
      <View style={styles.body}>
        {taste.loved.length > 0 ? <DishesYouLove loved={taste.loved.slice(0, 3)} /> : null}
        <Habits taste={taste} />
        {taste.months.length > 0 ? <YearInMeals {...taste} /> : null}
        <WhereBeen places={taste.places} />
      </View>
    </>
  );
}

function PeriodButton({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const { colours } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.period, { backgroundColor: selected ? colours.card : "transparent" }]}
    >
      <Text weight={600} colour={selected ? colours.ink : colours.muted}>
        {label}
      </Text>
    </Pressable>
  );
}

function DishesYouLove({ loved }: { loved: LovedDish[] }) {
  const { colours } = useTheme();
  const isBigText = useBigText();
  return (
    <View style={{ gap: 14 }}>
      <Text accessibilityRole="header" weight={600} size={20}>
        Dishes you love
      </Text>
      {loved.map(({ name, times, place, photo }) => {
        const often = times === 1 ? "Once" : `${times} times`;
        const count = (
          <Text weight={600} size={15}>
            {often}
          </Text>
        );
        return (
          <ToPlace
            key={`${place.id} ${name}`}
            id={place.id}
            label={`${name} at ${place.name}, ${often.toLowerCase()}`}
          >
            {photo ? (
              <Photo name={photo} kind={place.kind} style={styles.dish} />
            ) : (
              <Drawing kind={place.kind} style={styles.dish} />
            )}
            <View style={{ flex: 1, gap: 2 }}>
              <Text weight={600} size={17}>
                {name}
              </Text>
              <Text size={15} colour={colours.muted}>
                {place.name}
              </Text>
              {isBigText ? count : null}
            </View>
            {isBigText ? null : count}
            <Heart size={17} color={colours.highlight} strokeWidth={2.4} />
          </ToPlace>
        );
      })}
    </View>
  );
}

function Habits({ taste: { mostVisited, mostWith, kinds } }: { taste: Taste }) {
  const { colours } = useTheme();
  const top = kinds.reduce((most, one) => (one.visits > most.visits ? one : most));
  const facts = [
    mostVisited && {
      icon: Repeat2,
      label: "You go back most to",
      value: mostVisited.place.name,
      visits: mostVisited.visits,
      placeId: mostVisited.place.id,
    },
    {
      icon: kindIcons[top.kind],
      label: "You go out most to",
      value: capital(kindWords[top.kind]),
      visits: top.visits,
    },
    mostWith && {
      icon: UsersRound,
      label: "Most often with",
      value: mostWith.name,
      visits: mostWith.visits,
    },
  ].filter((fact) => fact !== undefined);
  return (
    <View>
      <Text accessibilityRole="header" weight={600} size={20}>
        Your habits
      </Text>
      {facts.map(({ icon, label, value, visits, placeId }, index) => {
        const often = countOf(visits, "visit");
        const inside = <Fact icon={icon} label={label} value={value} often={often} />;
        const spoken = `${label} ${value}, ${often}`;
        return (
          <View
            key={label}
            style={{ borderColor: colours.card, borderTopWidth: index === 0 ? 0 : 1 }}
          >
            {placeId ? (
              <ToPlace id={placeId} label={spoken}>
                {inside}
              </ToPlace>
            ) : (
              <View accessible accessibilityLabel={spoken} style={styles.row}>
                {inside}
              </View>
            )}
          </View>
        );
      })}
    </View>
  );
}

function Fact({
  icon: Icon,
  label,
  value,
  often,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  often: string;
}) {
  const { colours } = useTheme();
  const isBigText = useBigText();
  const count = (
    <Text size={15} colour={colours.muted}>
      {often}
    </Text>
  );
  return (
    <>
      <View style={[styles.icon, { backgroundColor: colours.card }]}>
        <Icon size={21} color={colours.accent} />
      </View>
      <View style={{ flex: 1, paddingVertical: 12 }}>
        <Text size={14} colour={colours.muted}>
          {label}
        </Text>
        <Text weight={600} size={17}>
          {value}
        </Text>
        {isBigText ? count : null}
      </View>
      {isBigText ? null : count}
    </>
  );
}

function ToPlace({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <Link href={{ pathname: "/place/[id]", params: { id } }} asChild>
      <Pressable accessibilityRole="button" accessibilityLabel={label} style={styles.row}>
        {children}
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  clock: { position: "absolute", left: 0, right: 0, top: 0 },
  soup: { width: 84, height: 84, borderRadius: 42, alignItems: "center", justifyContent: "center" },
  soon: { gap: 8, paddingHorizontal: 32, paddingTop: 22 },
  periods: { gap: 4, paddingHorizontal: 14, paddingTop: 10 },
  period: { minHeight: 44, paddingHorizontal: 14, borderRadius: 12, justifyContent: "center" },
  body: { gap: 34, paddingHorizontal: 20, paddingTop: 18 },
  row: { minHeight: 64, flexDirection: "row", alignItems: "center", gap: 14 },
  dish: { width: 64, height: 64, borderRadius: 18 },
  icon: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
});
