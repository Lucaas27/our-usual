import { useRouter } from "expo-router";
import { BookOpen, Globe, Lock, type LucideIcon, MapPin, Users } from "lucide-react-native";
import type { ReactNode } from "react";
import { Image, Pressable, StyleSheet, View } from "react-native";
import { useProfile } from "../account";
import {
  entryPhoto,
  type FoundList,
  type ListContent,
  type SharedList,
  useListContent,
} from "../lists";
import { countOf, listed, samePlace, useEntries, useTotals } from "../places";
import { useTheme } from "../theme";
import { Photo } from "./photo";
import { Text } from "./text";

/** The whole diary, at the top of the lists. */
export function DiaryRow({ onPress }: { onPress: () => void }) {
  const { places } = useTotals();
  const photo = useEntries().flatMap(({ visit }) => visit.photos)[0];
  return (
    <Row
      name="My diary"
      icon={Lock}
      text={`Only you, ${countOf(places, "place")}`}
      picture={
        photo ? <Photo name={photo} style={styles.picture} /> : <NoPicture icon={BookOpen} />
      }
      onPress={onPress}
    />
  );
}

export function ListRow({
  list,
  isTogether = false,
}: {
  list: SharedList;
  /** On the profile of someone who is in it too, where who else is in it matters less. */
  isTogether?: boolean;
}) {
  const router = useRouter();
  const me = useProfile()?.id;
  const content = useListContent(list.id);
  const icon = audienceIcons[list.audience] ?? Users;
  // Only once this phone has opened the list does it know what is in there.
  const places = content && countOf(placesIn(content), "place");
  return (
    <Row
      name={list.name}
      icon={icon}
      text={[isTogether ? "You’re in this one" : whoSeesIt(list, me), places]
        .filter(Boolean)
        .join(", ")}
      news={list.news}
      picture={<ListPicture listId={list.id} content={content} icon={icon} />}
      onPress={() => router.push({ pathname: "/list/[id]", params: { id: list.id } })}
    />
  );
}

/** A public list that this person isn't in, on the profile of someone who is. */
export function FoundListRow({ list }: { list: FoundList }) {
  const router = useRouter();
  return (
    <Row
      name={list.name}
      icon={Globe}
      text={`Public, ${countOf(list.places, "place")}`}
      picture={
        <Wall
          icon={Globe}
          sources={list.photos.map(({ photo, ...at }) =>
            entryPhoto({ listId: list.id, ...at }, photo, true),
          )}
        />
      }
      onPress={() => router.push({ pathname: "/public/[id]", params: { id: list.id } })}
    />
  );
}

const audienceIcons = { me: Lock, people: Users, public: Globe };

function whoSeesIt(list: SharedList, me: string | undefined) {
  if (list.audience === "me") return "Only you";
  if (list.audience === "people") return whoIsIn(list, me);
  return list.ownerId === me ? "Public" : `Public, by ${ownerOf(list)}`;
}
const ownerOf = ({ people, ownerId }: SharedList) =>
  people.find(({ id }) => id === ownerId)?.name ?? "Someone";

/** The way to everyone's public lists, below a person's own. */
export function PublicListsRow() {
  const router = useRouter();
  return (
    <Row
      name="Public lists"
      icon={Globe}
      text="Find lists by town and kind of place"
      picture={<NoPicture icon={MapPin} />}
      onPress={() => router.push("/public")}
    />
  );
}

/** "With Sam", or for someone else's list, "Priya and 4 others". */
export function whoIsIn({ people, ownerId }: SharedList, me: string | undefined) {
  const others = people.filter(({ id, joined }) => joined && id !== me);
  if (others.length === 0) return "Nobody else yet";
  const first = others.find(({ id }) => id === ownerId) ?? others[0]!;
  const names =
    others.length > 2
      ? `${first.name} and ${others.length - 1} others`
      : listed([first, ...others.filter((one) => one !== first)].map(({ name }) => name));
  return ownerId === me ? `With ${names}` : names;
}

/** Two people's visits to one place count once. */
const placesIn = ({ entries }: ListContent) =>
  entries.filter(
    ({ place }, index) => entries.findIndex((e) => samePlace(e.place, place)) === index,
  ).length;

function ListPicture({
  listId,
  content,
  icon,
}: {
  listId: string;
  content: ListContent | undefined;
  icon: LucideIcon;
}) {
  const sources = [...(content?.entries ?? [])]
    .sort((a, b) => b.addedAt - a.addedAt)
    .flatMap(({ id, personId, visit }) =>
      (visit?.photos ?? []).map((name) => entryPhoto({ listId, personId, id }, name)),
    );
  return <Wall sources={sources} icon={icon} />;
}

/** Four photos, or one until there are four. */
function Wall({ sources, icon }: { sources: ReturnType<typeof entryPhoto>[]; icon: LucideIcon }) {
  const { colours } = useTheme();
  if (sources.length === 0) return <NoPicture icon={icon} />;
  const shown = sources.slice(0, sources.length < 4 ? 1 : 4);
  return (
    <View style={[styles.picture, styles.wall, { backgroundColor: colours.card }]}>
      {shown.map((source) => (
        <Image
          key={source.uri}
          source={source}
          accessible={false}
          style={shown.length === 1 ? styles.whole : styles.quarter}
        />
      ))}
    </View>
  );
}

function NoPicture({ icon: Icon }: { icon: LucideIcon }) {
  const { colours } = useTheme();
  return (
    <View style={[styles.picture, styles.none, { backgroundColor: colours.card }]}>
      <Icon size={26} color={colours.muted} />
    </View>
  );
}

function Row({
  name,
  icon: Icon,
  text,
  news = 0,
  picture,
  onPress,
}: {
  name: string;
  icon: LucideIcon;
  text: string;
  news?: number;
  picture: ReactNode;
  onPress: () => void;
}) {
  const { colours } = useTheme();
  const isNew = news > 0;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[name, text, isNew && `${news} new`].filter(Boolean).join(", ")}
      onPress={onPress}
      style={({ pressed }) => [styles.row, { opacity: pressed ? 0.8 : 1 }]}
    >
      {picture}
      <View style={{ flex: 1, gap: 4 }}>
        <Text weight={600} size={18}>
          {name}
        </Text>
        <View style={styles.line}>
          <Icon size={15} color={colours.muted} style={{ marginTop: 3 }} />
          <Text size={15} colour={colours.muted} style={{ flexShrink: 1 }}>
            {text}
          </Text>
        </View>
      </View>
      {isNew ? (
        <View style={[styles.news, { backgroundColor: colours.highlight }]}>
          <Text weight={600} size={14} colour={colours.onHighlight} maxFontSizeMultiplier={1.3}>
            {news > 99 ? "99+" : news} new
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 16 },
  line: { flexDirection: "row", alignItems: "flex-start", gap: 7 },
  picture: { width: 76, height: 76, borderRadius: 20, overflow: "hidden" },
  none: { alignItems: "center", justifyContent: "center" },
  wall: { flexDirection: "row", flexWrap: "wrap", gap: 2 },
  whole: { width: 76, height: 76 },
  quarter: { width: 37, height: 37 },
  news: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
});
