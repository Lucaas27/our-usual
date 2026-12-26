import { useRouter } from "expo-router";
import { ChevronDown, ChevronRight, MapPin, PencilLine } from "lucide-react-native";
import { useEffect, useState } from "react";
import { ActivityIndicator, Linking, Pressable, StyleSheet, View } from "react-native";
import { type Place, type PlaceInfo, samePlace, usePlaces, useWants, type Want } from "../places";
import { type Area, distance, mapStart, useSearchArea } from "../search-area";
import type { Position } from "../squares";
import { useTheme } from "../theme";
import { finds, savePlacesAround, searchUkPlaces } from "../uk-places";
import { Button } from "./button";
import { Field } from "./field";
import { MapPicker } from "./map-picker";
import { ScoreCup } from "./score-cup";
import { Text } from "./text";
import { WantMark } from "./want-mark";

type Download = "loading" | "done" | "some-missing" | "failed" | "no-signal";

/** Copies the places around an area to the phone. Searching works before, during and after. */
function useDownload(area: Area | undefined) {
  const [result, setResult] = useState<{ of: string; download: Download }>();
  const [attempt, setAttempt] = useState(0);
  const wanted = area && JSON.stringify([area.position, attempt]);
  useEffect(() => {
    if (!wanted) return;
    let open = true;
    const finish = (download: Download) => {
      if (open) setResult({ of: wanted, download });
    };
    const [position] = JSON.parse(wanted) as [Position, number];
    savePlacesAround(position).then(
      ({ missing, noSignal }) => {
        if (missing === 0) finish("done");
        else if (missing < 9) finish("some-missing");
        else finish(noSignal ? "no-signal" : "failed");
      },
      (error) => {
        console.error(error);
        finish("failed");
      },
    );
    return () => {
      open = false;
    };
  }, [wanted]);
  return {
    download: result && result.of === wanted ? result.download : ("loading" as const),
    retry: () => setAttempt(attempt + 1),
  };
}

/** How many places to list at first, and how many more each time. */
const firstFew = 15;
const more = 20;

type Option = { saved?: Place | Want; place: PlaceInfo; metresAway?: number };

/** Your own places first when you type, then real ones. Nothing is offered twice. */
function options(
  text: string,
  saved: (Place | Want)[],
  area: Area | undefined,
  limit: number,
): { options: Option[]; anyFound: boolean; hasMore: boolean } {
  const typed = text.trim() !== "";
  // One extra, to know whether there are more.
  const all = area ? searchUkPlaces(text, area.position, limit + 1) : [];
  const found = all.slice(0, limit);
  const mine = typed ? saved.filter((place) => finds(text, place)).slice(0, 4) : [];
  const near = found
    .map(({ metresAway, ...place }): Option => {
      const known = saved.find((other) => samePlace(other, place));
      return { saved: known, place: known ?? place, metresAway };
    })
    .filter(({ saved: known }) => !known || !mine.includes(known));
  const metresTo = (place: PlaceInfo) => found.find((other) => samePlace(other, place))?.metresAway;
  const shown = [
    ...mine.map((place): Option => ({ saved: place, place, metresAway: metresTo(place) })),
    ...near,
  ];
  // With nothing nearby to suggest, the places you know are better than an empty screen.
  return shown.length > 0 || typed
    ? { options: shown, anyFound: found.length > 0, hasMore: all.length > limit }
    : {
        options: saved.slice(0, 4).map((place) => ({ saved: place, place })),
        anyFound: false,
        hasMore: false,
      };
}

/** Find a place: one of your own, a real one nearby, or go on to add it by hand. */
export function PlaceSearch({
  label,
  text,
  shared,
  onText,
  onPick,
  onHand,
}: {
  label: string;
  text: string;
  /** Where a maps app said the place is, to look there first. */
  shared?: Position;
  onText: (text: string) => void;
  onPick: (place: PlaceInfo, saved?: Place | Want) => void;
  onHand: () => void;
}) {
  const [choosingArea, setChoosingArea] = useState(false);
  const { colours } = useTheme();
  const router = useRouter();
  const saved = [...usePlaces(), ...useWants()];
  const { area, location, locate, choose } = useSearchArea(shared);
  const typed = text.trim();
  // Until you answer about location, there's no point downloading Manchester unless you search.
  const waiting = location === "ask" && area?.around === "Manchester" && !typed;
  const searched = waiting ? undefined : area;
  const { download, retry } = useDownload(searched);
  // Another search starts from the first few again.
  const search = JSON.stringify([typed, searched?.position]);
  const [asked, setAsked] = useState({ of: search, limit: firstFew });
  const limit = asked.of === search ? asked.limit : firstFew;
  const { options: shown, anyFound, hasMore } = options(text, saved, searched, limit);
  const near =
    area &&
    {
      you: "near you",
      chosen: "in the area you chose",
      shared: "near the place you shared",
      Manchester: "near central Manchester",
    }[area.around];

  return (
    <View style={{ gap: 14 }}>
      <Field
        label={label}
        value={text}
        onChangeText={onText}
        placeholder="Name of the place"
        autoCapitalize="words"
        autoCorrect={false}
        returnKeyType="search"
        clearButtonMode="while-editing"
        maxLength={100}
      />

      {location === "ask" ? (
        <View style={[styles.card, { backgroundColor: colours.card }]}>
          <Text>Allow your location to see places near you. We don’t store where you are.</Text>
          <Button label="Use my location" icon={MapPin} height={44} onPress={locate} />
        </View>
      ) : null}
      {location === "off" && area?.around === "Manchester" ? (
        <Notice
          text="Location is off for TasteDiary, so choose an area to search."
          action="Open Settings"
          onPress={() => void Linking.openSettings()}
        />
      ) : null}
      {location === "failed" ? (
        <Notice text="Couldn’t find where you are." action="Find me again" onPress={locate} />
      ) : null}

      {near ? (
        <View style={styles.area}>
          <Text size={15} colour={colours.muted} style={{ flex: 1 }}>
            {waiting ? "Or choose where to look" : `Places ${near}`}
          </Text>
          {location === "on" && (area.around === "chosen" || area.around === "shared") ? (
            <TextButton label="Near me" onPress={locate} />
          ) : null}
          {location === "off" && area.around === "chosen" ? (
            <TextButton label="Turn on location" onPress={() => void Linking.openSettings()} />
          ) : null}
          <TextButton
            label={waiting ? "Choose area" : "Change area"}
            onPress={() => setChoosingArea(true)}
          />
        </View>
      ) : (
        <Loading text="Finding where you are…" />
      )}

      {shown.length > 0 ? (
        <View style={{ gap: 4 }}>
          {shown.map((option) => (
            <OptionRow
              key={option.saved?.id ?? option.place.overtureId}
              option={option}
              showDistance={area?.around === "you" && !area.rough}
              onPress={() => onPick(option.place, option.saved)}
            />
          ))}
        </View>
      ) : null}
      {hasMore ? (
        <Button
          label="Show more places"
          icon={ChevronDown}
          tone="card"
          height={48}
          onPress={() => setAsked({ of: search, limit: limit + more })}
        />
      ) : null}

      {!searched ? null : download === "loading" ? (
        anyFound ? null : (
          <Loading text="Getting places for this area…" />
        )
      ) : download === "no-signal" ? (
        <Notice
          text="No signal, and this area isn’t on your phone yet. You can still add a place by hand."
          action="Try again"
          onPress={retry}
        />
      ) : download === "failed" ? (
        <Notice
          text="Couldn’t download the places here. You can still add one by hand."
          action="Try again"
          onPress={retry}
        />
      ) : (
        <>
          {shown.length > 0 ? null : (
            <Text accessibilityLiveRegion="polite" size={15} colour={colours.muted}>
              {typed
                ? `No “${typed}” ${near}. Change the area, or add it by hand.`
                : `No places ${near} yet. We only know places in the UK. Change the area, or add one by hand.`}
            </Text>
          )}
          {download === "some-missing" ? (
            <Notice
              text="Some of the places here couldn’t be downloaded."
              action="Try again"
              onPress={retry}
            />
          ) : null}
        </>
      )}

      <Button
        label={typed ? `Add “${typed}” by hand` : "Add a place by hand"}
        icon={PencilLine}
        tone="card"
        height={48}
        onPress={onHand}
      />
      <Pressable
        accessibilityRole="link"
        onPress={() => router.push("/credits")}
        style={styles.credit}
      >
        <Text size={13} colour={colours.muted}>
          Places from Overture Maps and others. See credits
        </Text>
      </Pressable>

      {choosingArea ? (
        <MapPicker
          title="Choose an area"
          hint="Move the map to where you want to look."
          action="Look for places here"
          start={
            area?.around === "chosen" || area?.around === "shared" ? area.position : mapStart()
          }
          zoom={12}
          onPick={(position) => {
            setChoosingArea(false);
            choose(position);
          }}
          onClose={() => setChoosingArea(false)}
        />
      ) : null}
    </View>
  );
}

function OptionRow({
  option: { saved, place, metresAway },
  showDistance,
  onPress,
}: {
  option: Option;
  showDistance: boolean;
  onPress: () => void;
}) {
  const { colours } = useTheme();
  const details = [
    place.kind,
    place.address ?? "no address",
    showDistance && metresAway !== undefined ? distance(metresAway) : undefined,
  ];
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.option, { opacity: pressed ? 0.7 : 1 }]}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text weight={600} size={17}>
          {place.name}
        </Text>
        <Text size={15} colour={colours.muted}>
          {details.filter(Boolean).join(", ")}
        </Text>
      </View>
      {!saved ? (
        <ChevronRight size={20} color={colours.muted} />
      ) : "score" in saved ? (
        <ScoreCup score={saved.score} size={36} />
      ) : (
        <WantMark size={36} />
      )}
    </Pressable>
  );
}

export function Loading({ text }: { text: string }) {
  const { colours } = useTheme();
  return (
    <View style={styles.loading}>
      <ActivityIndicator color={colours.muted} />
      <Text accessibilityLiveRegion="polite" size={15} colour={colours.muted}>
        {text}
      </Text>
    </View>
  );
}

function Notice({ text, action, onPress }: { text: string; action: string; onPress: () => void }) {
  return (
    <View style={styles.notice}>
      <Text accessibilityLiveRegion="polite" size={15} style={{ flex: 1 }}>
        {text}
      </Text>
      <TextButton label={action} onPress={onPress} />
    </View>
  );
}

export function TextButton({
  label,
  accessibilityLabel,
  onPress,
}: {
  label: string;
  accessibilityLabel?: string;
  onPress: () => void;
}) {
  const { colours } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={{ minHeight: 44, justifyContent: "center" }}
    >
      <Text weight={600} size={15} colour={colours.accent}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { padding: 18, gap: 14, borderRadius: 24 },
  area: { flexDirection: "row", alignItems: "center", gap: 16 },
  option: {
    minHeight: 56,
    paddingVertical: 6,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  loading: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 10 },
  notice: { flexDirection: "row", alignItems: "center", gap: 16 },
  credit: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
});
