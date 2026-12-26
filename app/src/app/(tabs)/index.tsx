import { Link, useRouter } from "expo-router";
import {
  ArrowDown,
  ArrowUp,
  CalendarDays,
  List,
  type LucideIcon,
  Map as MapIcon,
  Plus,
  Search,
} from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import { Pressable, SectionList, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  addressToTellApart,
  capital,
  countOf,
  dateName,
  type Entry,
  monthName,
  photosOf,
  type Place,
  useEntries,
  usePlaces,
  useWants,
  visitLine,
  type Want,
} from "../../places";
import { type DiaryAsk, useDiaryAsk } from "../../diary-ask";
import { type Nearby, useNearbyWants } from "../../nearby";
import { onPicture, useTheme } from "../../theme";
import { DiaryMap } from "../../ui/diary-map";
import { Button, RoundButton } from "../../ui/button";
import { EntryRow } from "../../ui/entry-row";
import { KindPicture } from "../../ui/kind-picture";
import { readAccount } from "../../account";
import { readSetting, saveSetting } from "../../settings";
import { MonthView } from "../../ui/month-view";
import { NearbyLine } from "../../ui/nearby-line";
import { Photo } from "../../ui/photo";
import { placeLine, PlaceRow } from "../../ui/place-row";
import {
  PictureButton,
  PictureTitle,
  RimWithSeat,
  Saucers,
  StatusBarOverPicture,
  usePastPicture,
} from "../../ui/rim";
import { ScoreCup } from "../../ui/score-cup";
import { Text } from "../../ui/text";
import { WantMark } from "../../ui/want-mark";
import { WantRow } from "../../ui/want-row";

type Layout = "list" | "month" | "map";
type Tab = "been" | "try";
type Order = "latest" | "highest" | "lowest";

export default function DiaryScreen() {
  const [view, setView] = useState<Layout>("list");
  const [tab, setTab] = useState<Tab>("been");
  const [order, setOrder] = useState<Order>("latest");
  const { colours } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const height = insets.top + 276;
  const { isPast, onScroll, backToTop } = usePastPicture(height);
  const isOverPicture = view === "list" && !isPast;
  const nearby = useNearbyWants();

  const ask = useDiaryAsk();
  const [shown, setShown] = useState<DiaryAsk>({ turn: 0 });
  if (ask.turn !== shown.turn) {
    setShown(ask);
    setTab("been");
    setView(ask.towns ? "map" : "month");
    backToTop();
  }

  // Offered once. After that it waits in the profile.
  useEffect(() => {
    if (readSetting("sign-in-offered") || readAccount()) return;
    saveSetting("sign-in-offered", "yes");
    router.push("/sign-in");
  }, [router]);

  const search = () => router.push("/search");
  return (
    <View style={{ flex: 1, backgroundColor: colours.background }}>
      {view === "list" ? (
        <Diary
          tab={tab}
          onTab={setTab}
          order={order}
          onOrder={setOrder}
          height={height}
          isPast={isPast}
          onScroll={onScroll}
          nearby={nearby}
        />
      ) : view === "month" ? (
        <MonthView key={shown.turn} start={shown.month} />
      ) : (
        <DiaryMap key={shown.turn} towns={shown.towns} />
      )}
      <View pointerEvents="box-none" style={[styles.top, { top: insets.top + 4 }]}>
        {/* Places to try have no day, so they have no month either. */}
        <ViewSwitch
          view={view}
          views={tab === "try" ? ["list", "map"] : ["list", "month", "map"]}
          isOverPicture={isOverPicture}
          onChange={(next) => {
            if (next === view) return;
            setView(next);
            // From here on it opens as it always does.
            setShown({ turn: shown.turn });
            backToTop();
          }}
        />
        {/* The map has its own, for finding somewhere on it. */}
        {view === "map" ? null : isOverPicture ? (
          <PictureButton label="Search your diary" onPress={search}>
            <Search size={22} color={onPicture.ink} />
          </PictureButton>
        ) : (
          <RoundButton label="Search your diary" icon={Search} onPress={search} />
        )}
      </View>
    </View>
  );
}

type Row =
  | { type: "entry"; entry: Entry }
  | { type: "place"; place: Place }
  | { type: "want"; want: Want };

const idOf = (row: Row) =>
  row.type === "entry" ? row.entry.visit.id : row.type === "place" ? row.place.id : row.want.id;

/** Visits by month. The newest is the one at the top of the screen too. */
function byMonth(entries: Entry[]) {
  const months = new Map<string, { count: number; data: Row[] }>();
  entries.forEach((entry) => {
    const key = entry.visit.visitedOn.slice(0, 7);
    const month = months.get(key) ?? { count: 0, data: [] };
    month.count += 1;
    month.data.push({ type: "entry", entry });
    months.set(key, month);
  });
  return [...months].map(([key, month], index) => ({
    key,
    // The first month needs no name, because the top of the screen says when that was.
    title: index === 0 ? undefined : monthName(`${key}-01`),
    ...month,
  }));
}

function Diary({
  tab,
  onTab,
  order,
  onOrder,
  height,
  isPast,
  onScroll,
  nearby,
}: {
  tab: Tab;
  onTab: (tab: Tab) => void;
  order: Order;
  onOrder: (order: Order) => void;
  height: number;
  nearby: Nearby[];
} & Pick<ReturnType<typeof usePastPicture>, "isPast" | "onScroll">) {
  const { colours } = useTheme();
  const insets = useSafeAreaInsets();
  const places = usePlaces();
  const entries = useEntries();
  const wants = useWants();
  const router = useRouter();
  const isTry = tab === "try";
  const isLatest = order === "latest";
  const [latest] = entries;
  const rated = useMemo(
    () => (order === "lowest" ? [...places].reverse() : places),
    [order, places],
  );
  const [top] = rated;
  const photo = isTry ? undefined : isLatest ? latest?.visit.photos[0] : top && photosOf(top)[0];
  /** The place at the top of the screen. */
  const lead = isTry ? undefined : isLatest ? latest?.place : top;
  // Big letters need the whole width, so the button goes below them.
  const isBigText = useWindowDimensions().fontScale > 1.2;
  const sections = useMemo(() => {
    const one = (data: Row[]) => [{ key: "all", title: undefined, count: data.length, data }];
    if (isTry) return one(wants.map((want) => ({ type: "want", want })));
    if (isLatest) return byMonth(entries);
    return one(rated.map((place) => ({ type: "place", place })));
  }, [isTry, isLatest, wants, entries, rated]);
  return (
    <>
      <StatusBarOverPicture isPast={isPast} />
      {/* Draws only what's near the screen, because a long diary has many large photos. */}
      <SectionList<Row, (typeof sections)[number]>
        // Starts at the top again when what it lists changes.
        key={isTry ? "try" : order}
        sections={sections}
        keyExtractor={idOf}
        stickySectionHeadersEnabled={false}
        contentInsetAdjustmentBehavior="never"
        onScroll={onScroll}
        contentContainerStyle={{ paddingBottom: 32 }}
        renderSectionHeader={({ section }) =>
          section.title ? (
            <View style={styles.month}>
              <Text accessibilityRole="header" weight={600} size={20} style={{ flex: 1 }}>
                {section.title}
              </Text>
              <Text size={15} colour={colours.muted}>
                {countOf(section.count, "visit")}
              </Text>
            </View>
          ) : null
        }
        renderItem={({ item }) =>
          item.type === "entry" ? (
            <EntryRow entry={item.entry} />
          ) : (
            <View style={{ paddingHorizontal: 20 }}>
              {item.type === "place" ? (
                <View style={{ marginBottom: 14 }}>
                  <PlaceRow place={item.place} />
                </View>
              ) : (
                <WantRow want={item.want} />
              )}
            </View>
          )
        }
        ListHeaderComponent={
          <>
            <RimWithSeat
              height={height}
              picture={
                photo ? (
                  <Photo name={photo} kind={lead?.kind} style={{ flex: 1 }} />
                ) : lead ? (
                  <KindPicture kind={lead.kind} top={insets.top - 42} scale={1.1} />
                ) : (
                  <Saucers />
                )
              }
              shaded={photo !== undefined}
              colour={isTry ? colours.highlight : colours.accent}
              seat={
                isTry ? (
                  <WantMark size={84} />
                ) : latest && top ? (
                  <ScoreCup score={isLatest ? latest.visit.score : top.score} size={92} />
                ) : undefined
              }
              left={
                <TabButton
                  label="Been"
                  count={places.length}
                  selected={!isTry}
                  onPress={() => onTab("been")}
                />
              }
              right={
                <TabButton
                  end
                  label="Want to try"
                  count={wants.length}
                  selected={isTry}
                  onPress={() => onTab("try")}
                />
              }
            >
              {isTry ? (
                <View pointerEvents="box-none" style={[styles.next, isBigText && styles.stacked]}>
                  <PictureTitle
                    title={wants.length > 0 ? "Where next?" : "Where do you want to go next?"}
                    text={wants.length > 0 ? "Saved for later" : undefined}
                  />
                  <Button
                    label="Add a place"
                    icon={Plus}
                    tone="highlight"
                    height={46}
                    onPress={() => router.push("/want")}
                    style={{
                      borderRadius: 14,
                      paddingHorizontal: 14,
                      marginBottom: 14,
                      marginLeft: 20,
                    }}
                  />
                </View>
              ) : latest && top ? (
                isLatest ? (
                  <Lead
                    place={latest.place}
                    text={capital(dateName(latest.visit.visitedOn))}
                    more={visitLine(latest.visit)}
                  />
                ) : (
                  <Lead place={top} text={placeLine(top)} />
                )
              ) : (
                <PictureTitle title="Where did you last eat or drink?" />
              )}
            </RimWithSeat>
            <NearbyLine nearby={nearby} />
            {!isTry && latest ? (
              <OrderPicker order={order} onOrder={onOrder} />
            ) : (
              <View style={{ height: 22 }} />
            )}
          </>
        }
        ListEmptyComponent={
          isTry ? (
            <Text colour={colours.muted} style={styles.empty}>
              Heard about somewhere good? Add it here so you don’t forget.
            </Text>
          ) : latest ? undefined : (
            <Text colour={colours.muted} style={styles.empty}>
              Log that visit and it starts your diary.
            </Text>
          )
        }
      />
      {/* Photos keep passing under the clock, and its colour can't suit them all. */}
      {isPast ? (
        <View
          pointerEvents="none"
          style={[styles.clock, { height: insets.top, backgroundColor: colours.background }]}
        />
      ) : null}
    </>
  );
}

function OrderPicker({ order, onOrder }: { order: Order; onOrder: (order: Order) => void }) {
  const isLatest = order === "latest";
  const isLowest = order === "lowest";
  return (
    <View style={{ flexDirection: "row", gap: 4, paddingHorizontal: 14, paddingBottom: 18 }}>
      <OrderButton label="Latest" selected={isLatest} onPress={() => onOrder("latest")} />
      {/* Tapping it again turns the order round. */}
      <OrderButton
        label="Rating"
        spoken={isLatest ? undefined : `Rating, ${order} first`}
        icon={isLatest ? undefined : isLowest ? ArrowUp : ArrowDown}
        selected={!isLatest}
        onPress={() => onOrder(order === "highest" ? "lowest" : "highest")}
      />
    </View>
  );
}

function OrderButton({
  label,
  spoken = label,
  icon: Icon,
  selected,
  onPress,
}: {
  label: string;
  spoken?: string;
  icon?: LucideIcon;
  selected: boolean;
  onPress: () => void;
}) {
  const { colours } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={spoken}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.order, { backgroundColor: selected ? colours.card : "transparent" }]}
    >
      <Text weight={600} colour={selected ? colours.ink : colours.muted}>
        {label}
      </Text>
      {Icon ? <Icon size={17} color={colours.ink} strokeWidth={2.4} /> : null}
    </Pressable>
  );
}

/** The first in the list gets the big picture, and all of it can be tapped. */
function Lead({ place, text, more }: { place: Place; text: string; more?: string }) {
  return (
    <Link href={{ pathname: "/place/[id]", params: { id: place.id } }} asChild>
      <Pressable accessibilityRole="button" style={{ flex: 1 }}>
        <PictureTitle
          title={place.name}
          text={[[text, addressToTellApart(place)].filter(Boolean).join(", "), more]
            .filter(Boolean)
            .join("\n")}
        />
      </Pressable>
    </Link>
  );
}

function TabButton({
  label,
  count,
  selected,
  end = false,
  onPress,
}: {
  label: string;
  count: number;
  selected: boolean;
  end?: boolean;
  onPress: () => void;
}) {
  const { colours } = useTheme();
  const textAlign = end ? "right" : "left";
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityValue={{ text: countOf(count, "place") }}
      accessibilityState={{ selected }}
      hitSlop={10}
      onPress={onPress}
      style={{ gap: 1 }}
    >
      <Text
        weight={600}
        size={17}
        colour={selected ? colours.ink : colours.muted}
        maxFontSizeMultiplier={1.2}
        style={{ textAlign }}
      >
        {label}
      </Text>
      <Text size={14} colour={colours.muted} maxFontSizeMultiplier={1.3} style={{ textAlign }}>
        {countOf(count, "place")}
      </Text>
      <View
        style={[styles.underline, { backgroundColor: selected ? colours.accent : "transparent" }]}
      />
    </Pressable>
  );
}

const layouts = {
  list: { label: "List", icon: List },
  month: { label: "Month", icon: CalendarDays },
  map: { label: "Map", icon: MapIcon },
};

function ViewSwitch({
  view,
  views,
  isOverPicture,
  onChange,
}: {
  view: Layout;
  views: Layout[];
  isOverPicture: boolean;
  onChange: (view: Layout) => void;
}) {
  const { colours } = useTheme();
  const [back, icon, chosenBack, chosenIcon] = isOverPicture
    ? [onPicture.button, onPicture.ink, onPicture.ink, onPicture.dark]
    : [colours.card, colours.muted, colours.ink, colours.background];
  return (
    <View style={[styles.switch, { backgroundColor: back }]}>
      {views.map((option) => {
        const { label, icon: Icon } = layouts[option];
        const selected = view === option;
        return (
          <Pressable
            key={option}
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityState={{ selected }}
            hitSlop={{ top: 6, bottom: 6 }}
            onPress={() => onChange(option)}
            style={[styles.layout, selected && { backgroundColor: chosenBack }]}
          >
            <Icon size={20} color={selected ? chosenIcon : icon} strokeWidth={2.3} />
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  next: { flex: 1, flexDirection: "row", alignItems: "flex-end", paddingRight: 20 },
  stacked: { flexDirection: "column", alignItems: "flex-start" },
  top: {
    position: "absolute",
    left: 16,
    right: 16,
    flexDirection: "row",
    justifyContent: "space-between",
  },
  clock: { position: "absolute", left: 0, right: 0, top: 0 },
  empty: { textAlign: "center", paddingHorizontal: 20 },
  underline: { height: 3, borderRadius: 2, marginTop: 6 },
  switch: { padding: 4, borderRadius: 22, flexDirection: "row" },
  layout: {
    width: 46,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  order: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  month: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 6,
    paddingBottom: 16,
  },
});
