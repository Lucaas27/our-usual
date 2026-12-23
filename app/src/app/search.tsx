import { Link, useRouter } from "expo-router";
import { Search, X } from "lucide-react-native";
import { type ReactNode, useMemo, useState } from "react";
import { Pressable, SectionList, StyleSheet, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { markMatches, noteAround, searchDiary } from "../diary-search";
import {
  addressToTellApart,
  capital,
  countOf,
  dateName,
  type Entry,
  useEntries,
  useWants,
  visitLine,
  type Want,
} from "../places";
import { useTheme } from "../theme";
import { EntryPicture } from "../ui/entry-row";
import { StatusBarOverPicture } from "../ui/rim";
import { ScoreCup } from "../ui/score-cup";
import { Text } from "../ui/text";
import { WantMark } from "../ui/want-mark";

type Found = { type: "entry"; entry: Entry } | { type: "want"; want: Want };

export default function SearchScreen() {
  const [typed, setTyped] = useState("");
  const { colours, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const entries = useEntries();
  const wants = useWants();
  const sections = useMemo(() => {
    const found = searchDiary(typed, entries, wants);
    return [
      {
        title: countOf(found.entries.length, "visit"),
        data: found.entries.map((entry): Found => ({ type: "entry", entry })),
      },
      { title: "Want to try", data: found.wants.map((want): Found => ({ type: "want", want })) },
    ].filter(({ data }) => data.length > 0);
  }, [typed, entries, wants]);
  return (
    <View style={{ flex: 1, backgroundColor: colours.background, paddingTop: insets.top + 4 }}>
      <StatusBarOverPicture isPast />
      <View style={styles.top}>
        <View style={[styles.box, { backgroundColor: colours.card }]}>
          <Search size={20} color={colours.muted} />
          <TextInput
            accessibilityLabel="Search your diary"
            placeholder="Place, dish, person or note"
            placeholderTextColor={colours.muted}
            selectionColor={colours.accent}
            keyboardAppearance={isDark ? "dark" : "light"}
            maxFontSizeMultiplier={1.3}
            autoFocus
            autoCorrect={false}
            returnKeyType="search"
            value={typed}
            onChangeText={setTyped}
            style={[styles.input, { color: colours.ink }]}
          />
          {typed ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Clear"
              hitSlop={12}
              onPress={() => setTyped("")}
            >
              <X size={20} color={colours.muted} />
            </Pressable>
          ) : null}
        </View>
        <Pressable
          accessibilityRole="button"
          hitSlop={10}
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
        >
          <Text weight={600} size={17} colour={colours.accent} maxFontSizeMultiplier={1.3}>
            Cancel
          </Text>
        </Pressable>
      </View>
      {sections.length === 0 ? (
        <Text accessibilityLiveRegion="polite" colour={colours.muted} style={styles.empty}>
          {typed.trim() === ""
            ? "Find a meal by where it was, what you had, who was there or what you wrote."
            : `Nothing in your diary matches “${typed.trim()}”.`}
        </Text>
      ) : (
        <SectionList<Found, (typeof sections)[number]>
          sections={sections}
          keyExtractor={(found) => (found.type === "entry" ? found.entry.visit.id : found.want.id)}
          stickySectionHeadersEnabled={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          automaticallyAdjustKeyboardInsets
          contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: insets.bottom + 24 }}
          renderSectionHeader={({ section }) => (
            <Text accessibilityRole="header" size={15} colour={colours.muted} style={styles.title}>
              {section.title}
            </Text>
          )}
          renderItem={({ item }) =>
            item.type === "entry" ? (
              <FoundVisit entry={item.entry} typed={typed} />
            ) : (
              <FoundWant want={item.want} typed={typed} />
            )
          }
        />
      )}
    </View>
  );
}

function FoundVisit({ entry, typed }: { entry: Entry; typed: string }) {
  const { place, visit } = entry;
  const note = noteAround(visit.note, typed);
  return (
    <Row
      id={place.id}
      picture={<EntryPicture entry={entry} />}
      title={place.name}
      lines={[
        visitLine(visit) || place.kind,
        note && `“${note}”`,
        [capital(dateName(visit.visitedOn)), addressToTellApart(place)].filter(Boolean).join(", "),
      ]}
      end={<ScoreCup score={visit.score} size={48} />}
      typed={typed}
    />
  );
}

function FoundWant({ want, typed }: { want: Want; typed: string }) {
  const note = noteAround(want.note, typed);
  return (
    <Row
      id={want.id}
      title={want.name}
      lines={[
        [want.kind, addressToTellApart(want)].filter(Boolean).join(", "),
        note && `“${note}”`,
      ]}
      end={<WantMark size={44} />}
      typed={typed}
    />
  );
}

function Row({
  id,
  picture,
  title,
  lines,
  end,
  typed,
}: {
  id: string;
  picture?: ReactNode;
  title: string;
  lines: (string | undefined)[];
  end: ReactNode;
  typed: string;
}) {
  const { colours } = useTheme();
  return (
    <Link href={{ pathname: "/place/[id]", params: { id } }} asChild>
      <Pressable accessibilityRole="button" style={styles.row}>
        {picture}
        <View style={{ flex: 1, gap: 2 }}>
          <Text weight={600} size={18}>
            <Marked text={title} typed={typed} />
          </Text>
          {lines.filter(Boolean).map((line) => (
            <Text key={line} size={15} colour={colours.muted} numberOfLines={3}>
              <Marked text={line!} typed={typed} />
            </Text>
          ))}
        </View>
        {end}
      </Pressable>
    </Link>
  );
}

/** The text, with what was typed picked out in colour and weight. */
function Marked({ text, typed }: { text: string; typed: string }) {
  const { colours } = useTheme();
  return markMatches(text, typed).map((part, index) =>
    part.matches ? (
      <Text
        // The parts are only ever drawn again in the same order.
        key={index}
        weight={600}
        colour={colours.accent}
        style={styles.marked}
      >
        {part.text}
      </Text>
    ) : (
      part.text
    ),
  );
}

const styles = StyleSheet.create({
  top: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  box: {
    flex: 1,
    minHeight: 48,
    borderRadius: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
  },
  input: { flex: 1, paddingVertical: 12, fontFamily: "Onest_400Regular", fontSize: 17 },
  title: { paddingTop: 14, paddingBottom: 14 },
  row: { flexDirection: "row", alignItems: "center", gap: 14, marginBottom: 20 },
  empty: { textAlign: "center", paddingTop: 48, paddingHorizontal: 20, lineHeight: 23 },
  // Undefined sizes let it take the size of the text around it.
  marked: { fontSize: undefined, letterSpacing: undefined },
});
