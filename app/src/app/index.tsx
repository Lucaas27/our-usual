import type { CameraRef, LngLatBounds } from "@maplibre/maplibre-react-native";
import { Link, useRouter } from "expo-router";
import {
  CalendarDays,
  ChevronDown,
  List,
  Map as MapIcon,
  Plus,
  Search,
  UserRound,
} from "lucide-react-native";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Pressable,
  ScrollView,
  SectionList,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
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
} from "../places";
import { onPicture, useTheme } from "../theme";
import { MapCredit } from "../ui/base-map";
import { Button, RoundButton } from "../ui/button";
import { EntryRow } from "../ui/entry-row";
import { KindPicture } from "../ui/kind-picture";
import { readAccount } from "../account";
import { readSetting, saveSetting } from "../settings";
import { MapSummary } from "../ui/map-summary";
import { MonthView } from "../ui/month-view";
import { Photo } from "../ui/photo";
import { placeLine, PlaceRow } from "../ui/place-row";
import { hasPosition, isWithin, PlacesMap, showAll } from "../ui/places-map";
import {
  Fade,
  PictureButton,
  PictureTitle,
  RimWithSeat,
  Saucers,
  SideFact,
  StatusBarOverPicture,
  usePastPicture,
} from "../ui/rim";
import { ScoreCup } from "../ui/score-cup";
import { Text } from "../ui/text";
import { WantMark } from "../ui/want-mark";
import { WantRow } from "../ui/want-row";

type Layout = "list" | "month" | "map";
type Tab = "been" | "try";
type Order = "latest" | "best";

const corner = [
  { label: "Search", icon: Search, href: "/search" },
  { label: "Your profile", icon: UserRound, href: "/profile" },
] as const;

export default function DiaryScreen() {
  const [view, setView] = useState<Layout>("list");
  const [tab, setTab] = useState<Tab>("been");
  const [order, setOrder] = useState<Order>("latest");
  const { colours } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();

  // Offered once. After that it waits in the profile.
  useEffect(() => {
    if (readSetting("sign-in-offered") || readAccount()) return;
    saveSetting("sign-in-offered", "yes");
    router.push("/sign-in");
  }, [router]);

  return (
    <View style={{ flex: 1, backgroundColor: colours.background }}>
      {view === "list" ? (
        <Diary tab={tab} onTab={setTab} order={order} onOrder={setOrder} />
      ) : view === "month" ? (
        <MonthView />
      ) : (
        <PlacesOnMap />
      )}
      <View style={[styles.corner, { top: insets.top + 4 }]}>
        {corner.map(({ label, icon: Icon, href }) =>
          view === "month" ? (
            <RoundButton key={href} label={label} icon={Icon} onPress={() => router.push(href)} />
          ) : (
            <PictureButton key={href} label={label} onPress={() => router.push(href)}>
              <Icon size={22} color={onPicture.ink} />
            </PictureButton>
          ),
        )}
      </View>
      {/* Places to try have no day, so they have no month either. */}
      <BottomBar
        view={view}
        views={tab === "try" ? ["list", "map"] : ["list", "month", "map"]}
        onChange={setView}
      />
    </View>
  );
}

type Row =
  | { type: "entry"; entry: Entry }
  | { type: "place"; place: Place }
  | { type: "want"; want: Want };

const idOf = (row: Row) =>
  row.type === "entry" ? row.entry.visit.id : row.type === "place" ? row.place.id : row.want.id;

/** Visits by month. The newest is already at the top of the screen, so it isn't repeated. */
function byMonth(entries: Entry[]) {
  const months = new Map<string, { count: number; data: Row[] }>();
  entries.forEach((entry, index) => {
    const key = entry.visit.visitedOn.slice(0, 7);
    const month = months.get(key) ?? { count: 0, data: [] };
    month.count += 1;
    if (index > 0) month.data.push({ type: "entry", entry });
    months.set(key, month);
  });
  return [...months]
    .map(([key, month], index) => ({
      key,
      // The first month needs no name, because the top of the screen says when that was.
      title: index === 0 ? undefined : monthName(`${key}-01`),
      ...month,
    }))
    .filter(({ data }) => data.length > 0);
}

function Diary({
  tab,
  onTab,
  order,
  onOrder,
}: {
  tab: Tab;
  onTab: (tab: Tab) => void;
  order: Order;
  onOrder: (order: Order) => void;
}) {
  const { colours } = useTheme();
  const insets = useSafeAreaInsets();
  const places = usePlaces();
  const entries = useEntries();
  const wants = useWants();
  const router = useRouter();
  const height = insets.top + 276;
  const { isPast, onScroll } = usePastPicture(height);
  const isTry = tab === "try";
  const isLatest = order === "latest";
  const [latest] = entries;
  const [best] = places;
  const photo = isTry ? undefined : isLatest ? latest?.visit.photos[0] : best && photosOf(best)[0];
  /** The place at the top of the screen. */
  const lead = isTry ? undefined : isLatest ? latest?.place : best;
  // Big letters need the whole width, so the button goes below them.
  const isBigText = useWindowDimensions().fontScale > 1.2;
  const sections = useMemo(() => {
    const one = (data: Row[]) => [{ key: "all", title: undefined, count: data.length, data }];
    if (isTry) return one(wants.map((want) => ({ type: "want", want })));
    if (isLatest) return byMonth(entries);
    return one(places.slice(1).map((place) => ({ type: "place", place })));
  }, [isTry, isLatest, wants, entries, places]);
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
        contentContainerStyle={{ paddingBottom: insets.bottom + 120 }}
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
                  <Photo name={photo} style={{ flex: 1 }} />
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
                ) : latest && best ? (
                  <ScoreCup score={isLatest ? latest.visit.score : best.score} size={92} />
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
              <Pressable
                accessibilityRole="button"
                accessibilityHint="Opens your lists"
                onPress={() => router.push("/lists")}
                style={[styles.switcher, { top: insets.top + 4 }]}
              >
                <Text weight={600} size={17} colour={onPicture.ink}>
                  My diary
                </Text>
                <ChevronDown size={18} color={onPicture.ink} strokeWidth={2.5} />
              </Pressable>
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
              ) : latest && best ? (
                isLatest ? (
                  <Lead
                    place={latest.place}
                    text={capital(dateName(latest.visit.visitedOn))}
                    more={visitLine(latest.visit)}
                  />
                ) : (
                  <Lead place={best} text={placeLine(best)} />
                )
              ) : (
                <PictureTitle title="Where did you last eat or drink?" />
              )}
            </RimWithSeat>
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
  return (
    <View style={{ flexDirection: "row", gap: 4, paddingHorizontal: 14, paddingBottom: 18 }}>
      {(["latest", "best"] as const).map((option) => (
        <OrderButton
          key={option}
          label={option === "latest" ? "Latest" : "Best"}
          selected={order === option}
          onPress={() => onOrder(option)}
        />
      ))}
    </View>
  );
}

function OrderButton({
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
      style={[styles.order, { backgroundColor: selected ? colours.card : "transparent" }]}
    >
      <Text weight={600} colour={selected ? colours.ink : colours.muted}>
        {label}
      </Text>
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

function PlacesOnMap() {
  const [bounds, setBounds] = useState<LngLatBounds>();
  const [failed, setFailed] = useState(false);
  const [tapped, setTapped] = useState<string>();
  const camera = useRef<CameraRef>(null);
  const { colours } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const places = usePlaces();
  const wants = useWants();
  const all = [...places, ...wants];
  const pinned = all.filter(hasPosition);
  const inView = bounds ? pinned.filter((place) => isWithin(place, bounds)) : pinned;
  // The best place in view, until you tap another.
  const best = inView.find(({ id }) => id === tapped) ?? inView[0];
  const chosen = failed ? undefined : best;
  const last = chosen && "visits" in chosen ? chosen.visits[0] : undefined;
  return (
    <View style={{ flex: 1 }}>
      {/* The map is as light or dark as the theme, unlike a photo. */}
      <StatusBarOverPicture isPast />
      <RimWithSeat
        height={Math.max(260, window.height - insets.bottom - 380)}
        picture={
          <PlacesMap
            places={pinned}
            chosen={chosen?.id}
            onChoose={setTapped}
            onSettle={setBounds}
            onFailed={setFailed}
            camera={camera}
          />
        }
        colour={chosen && !last ? colours.highlight : colours.accent}
        seat={
          !chosen ? undefined : "score" in chosen ? (
            <ScoreCup score={chosen.score} size={92} />
          ) : (
            <WantMark size={84} />
          )
        }
        left={
          last ? (
            <SideFact label="Last visit" value={capital(dateName(last.visitedOn, "short"))} />
          ) : null
        }
        right={
          // Only what the last visit said, because an older answer may be out of date.
          last?.wouldGoBack === undefined ? null : (
            <SideFact end label="Would go back" value={last.wouldGoBack ? "Yes" : "No"} />
          )
        }
      >
        <MapCredit bottom={10} onPress={() => router.push("/credits")} />
      </RimWithSeat>
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 6,
          paddingBottom: insets.bottom + 96,
        }}
      >
        <MapSummary
          hasPins={pinned.length > 0}
          chosen={chosen}
          withoutPosition={all.length - pinned.length}
          failed={failed}
          onShowAll={() => {
            setTapped(undefined);
            showAll(camera.current, pinned);
          }}
        />
      </ScrollView>
    </View>
  );
}

const layouts = {
  list: { label: "List", icon: List },
  month: { label: "Month", icon: CalendarDays },
  map: { label: "Map", icon: MapIcon },
};

function BottomBar({
  view,
  views,
  onChange,
}: {
  view: Layout;
  views: Layout[];
  onChange: (view: Layout) => void;
}) {
  const { colours } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  return (
    <View
      pointerEvents="box-none"
      style={[styles.bottomBar, { paddingBottom: Math.max(insets.bottom - 6, 16) }]}
    >
      <Fade />
      <View style={[styles.switch, { backgroundColor: colours.card }]}>
        {views.map((option) => {
          const { label, icon: Icon } = layouts[option];
          const selected = view === option;
          return (
            <Pressable
              key={option}
              accessibilityRole="button"
              accessibilityLabel={label}
              accessibilityState={{ selected }}
              onPress={() => onChange(option)}
              style={[styles.layout, selected && { backgroundColor: colours.ink }]}
            >
              <Icon
                size={21}
                color={selected ? colours.background : colours.muted}
                strokeWidth={2.5}
              />
              {/* Only the open one has room for its name. */}
              {selected ? (
                <Text weight={600} colour={colours.background} maxFontSizeMultiplier={1.1}>
                  {label}
                </Text>
              ) : null}
            </Pressable>
          );
        })}
      </View>
      <Button
        label="Log a visit"
        icon={Plus}
        maxFontSizeMultiplier={1.1}
        onPress={() => router.push("/log")}
        style={{ borderRadius: 18, paddingHorizontal: 16 }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  next: { flex: 1, flexDirection: "row", alignItems: "flex-end", paddingRight: 20 },
  stacked: { flexDirection: "column", alignItems: "flex-start" },
  // Above the picture's own button, which fills all of it.
  switcher: {
    position: "absolute",
    zIndex: 1,
    left: 20,
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  corner: { position: "absolute", right: 16, flexDirection: "row", gap: 8 },
  clock: { position: "absolute", left: 0, right: 0, top: 0 },
  empty: { textAlign: "center", paddingHorizontal: 20 },
  underline: { height: 3, borderRadius: 2, marginTop: 6 },
  bottomBar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: 56,
    paddingHorizontal: 16,
    flexDirection: "row",
    justifyContent: "space-between",
  },
  switch: { padding: 4, borderRadius: 18, flexDirection: "row" },
  layout: {
    minWidth: 46,
    height: 48,
    paddingHorizontal: 11,
    borderRadius: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
  },
  order: { minHeight: 44, paddingHorizontal: 14, borderRadius: 12, justifyContent: "center" },
  month: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 6,
    paddingBottom: 16,
  },
});
