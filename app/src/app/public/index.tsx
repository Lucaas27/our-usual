import { useFocusEffect, useRouter } from "expo-router";
import { ChevronLeft, Globe, MapPin } from "lucide-react-native";
import { useCallback, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useProfile } from "../../account";
import { entryPhoto, findPublicLists, type FoundList, useLists } from "../../lists";
import { countOf, type Kind, kinds } from "../../places";
import { useTheme } from "../../theme";
import { keepTown, lastTown, type Town } from "../../towns";
import { Button, RoundButton } from "../../ui/button";
import { ListNotice } from "../../ui/list-notice";
import { ListsNeedAccount } from "../../ui/lists-need-account";
import { StatusBarOverPicture } from "../../ui/rim";
import { Text } from "../../ui/text";
import { TownSheet } from "../../ui/town-sheet";
import { wordsFor } from "../../ui/work";

type Answer = { of: string; lists: FoundList[]; more: boolean };

/** Everyone's public lists, by town and kind of place. */
export default function PublicListsScreen() {
  const { colours } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const me = useProfile()?.id;
  const [town, setTown] = useState(lastTown);
  const [kind, setKind] = useState<Kind>();
  const [isChoosing, setIsChoosing] = useState(false);
  const [answer, setAnswer] = useState<Answer>();
  const [problem, setProblem] = useState<string>();
  const wanted = town && `${town.name}, ${town.county}, ${kind ?? "all"}`;

  const turn = useRef(0);
  const look = useCallback(() => {
    if (!town || !wanted || !me) return;
    turn.current += 1;
    const mine = turn.current;
    findPublicLists(town, kind).then(
      (lists) => {
        if (mine !== turn.current) return;
        setProblem(undefined);
        setAnswer({ of: wanted, ...lists });
      },
      (error: unknown) => {
        if (mine === turn.current) setProblem(wordsFor(error));
      },
    );
  }, [town, kind, wanted, me]);
  // Asked again on coming back, because a list may have been made private.
  useFocusEffect(look);

  const choose = (chosen: Town) => {
    keepTown(chosen);
    setProblem(undefined);
    setTown(chosen);
    setIsChoosing(false);
  };
  const pickKind = (chosen?: Kind) => {
    setProblem(undefined);
    setKind(chosen);
  };
  const found = answer && answer.of === wanted ? answer : undefined;
  const count = found && `${found.more ? "The first " : ""}${countOf(found.lists.length, "list")}`;

  return (
    <View style={{ flex: 1, backgroundColor: colours.background }}>
      <StatusBarOverPicture isPast />
      <FlatList
        data={me && found && !problem ? found.lists : []}
        keyExtractor={({ id }) => id}
        renderItem={({ item }) => <FoundRow list={item} town={town?.name ?? ""} />}
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={{
          gap: 22,
          paddingTop: insets.top + 4,
          paddingBottom: insets.bottom + 24,
        }}
        ListHeaderComponent={
          <View style={{ gap: 18 }}>
            <View style={styles.side}>
              <RoundButton
                label="Back"
                icon={ChevronLeft}
                onPress={() => (router.canGoBack() ? router.back() : router.replace("/lists"))}
              />
            </View>
            <Text
              accessibilityRole="header"
              weight={600}
              size={30}
              style={[styles.side, { lineHeight: 36 }]}
            >
              Public lists
            </Text>
            {!me ? (
              <View style={styles.side}>
                <ListsNeedAccount />
              </View>
            ) : (
              <>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={town ? `${town.name}, change town` : "Choose a town"}
                  onPress={() => setIsChoosing(true)}
                  style={({ pressed }) => [
                    styles.town,
                    { backgroundColor: colours.card, opacity: pressed ? 0.8 : 1 },
                  ]}
                >
                  <MapPin size={20} color={colours.ink} />
                  <Text weight={600} style={{ flex: 1 }}>
                    {town?.name ?? "Choose a town"}
                  </Text>
                  {town ? (
                    <Text weight={600} size={15} colour={colours.accent}>
                      Change
                    </Text>
                  ) : null}
                </Pressable>
                {town ? (
                  <>
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.kinds}
                    >
                      {[undefined, ...kinds].map((option) => (
                        <Button
                          key={option ?? "all"}
                          label={option ?? "All"}
                          tone={option === kind ? "accent" : "card"}
                          selected={option === kind}
                          height={44}
                          onPress={() => pickKind(option)}
                        />
                      ))}
                    </ScrollView>
                    {problem ? (
                      <ListNotice problem={problem} onRetry={look} />
                    ) : !found ? (
                      <ActivityIndicator
                        accessibilityLabel="Looking for lists"
                        color={colours.muted}
                      />
                    ) : (
                      <Text
                        accessibilityLiveRegion="polite"
                        size={15}
                        colour={colours.muted}
                        style={[styles.side, { lineHeight: 22 }]}
                      >
                        {found.lists.length > 0
                          ? `${count} with places here`
                          : `No public lists here yet${kind ? ` for ${kindWords[kind]}` : ""}. Make one of yours public to be the first.`}
                      </Text>
                    )}
                  </>
                ) : (
                  <Text colour={colours.muted} style={[styles.side, { lineHeight: 24 }]}>
                    See where other people like to eat and drink, and save the places you want to
                    try.
                  </Text>
                )}
              </>
            )}
          </View>
        }
      />
      {isChoosing ? <TownSheet onTown={choose} onClose={() => setIsChoosing(false)} /> : null}
    </View>
  );
}

const kindWords: Record<Kind, string> = {
  Coffee: "coffee",
  Restaurant: "restaurants",
  "Pub or bar": "pubs and bars",
  Bakery: "bakeries",
  Takeaway: "takeaways",
};

function FoundRow({ list, town }: { list: FoundList; town: string }) {
  const { colours } = useTheme();
  const router = useRouter();
  const isIn = useLists().lists.some(({ id }) => id === list.id);
  const by = list.ownerId === useProfile()?.id ? "Yours" : `By ${list.owner}`;
  const places = `${countOf(list.places, "place")} in ${town}`;
  const shown = list.photos.slice(0, list.photos.length < 4 ? 1 : 4);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${list.name}, ${by}, ${places}`}
      onPress={() =>
        router.push({ pathname: isIn ? "/list/[id]" : "/public/[id]", params: { id: list.id } })
      }
      style={({ pressed }) => [styles.row, { opacity: pressed ? 0.8 : 1 }]}
    >
      <View style={[styles.wall, { backgroundColor: colours.card }]}>
        {shown.length === 0 ? <Globe size={28} color={colours.muted} /> : null}
        {shown.map(({ photo, ...at }) => (
          <Image
            key={`${at.id} ${photo}`}
            source={entryPhoto({ listId: list.id, ...at }, photo, true)}
            accessible={false}
            style={shown.length === 1 ? styles.whole : styles.quarter}
          />
        ))}
      </View>
      <View style={{ flex: 1, gap: 3 }}>
        <Text weight={600} size={18}>
          {list.name}
        </Text>
        <Text size={15} colour={colours.muted}>
          {by}
        </Text>
        <Text size={15} colour={colours.muted}>
          {places}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  side: { marginHorizontal: 20 },
  town: {
    minHeight: 56,
    marginHorizontal: 20,
    paddingHorizontal: 18,
    borderRadius: 18,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  kinds: { gap: 8, paddingHorizontal: 20 },
  row: { flexDirection: "row", alignItems: "center", gap: 16, marginHorizontal: 20 },
  wall: {
    width: 92,
    height: 92,
    borderRadius: 20,
    overflow: "hidden",
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  whole: { width: 92, height: 92 },
  quarter: { width: 45, height: 45 },
});
