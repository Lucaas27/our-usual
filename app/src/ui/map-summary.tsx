import { Link } from "expo-router";
import { Pressable, View } from "react-native";
import { useTheme } from "../theme";
import { Button } from "./button";
import { Drawing } from "./drawing";
import { Picture } from "./place-row";
import type { Pinned } from "./places-map";
import { ScoreCup } from "./score-cup";
import { Text } from "./text";
import { WantMark } from "./want-mark";

/** The sheet under the map: what's in view, and the place whose pin is chosen. */
export function MapSummary({
  pinned,
  inView,
  chosen,
  withoutPosition,
  failed,
  onShowAll,
}: {
  pinned: Pinned[];
  inView: Pinned[];
  chosen?: Pinned;
  withoutPosition: number;
  failed: boolean;
  onShowAll: () => void;
}) {
  const { colours } = useTheme();
  const been = inView.filter((place) => "score" in place).length;
  const title =
    pinned.length === 0
      ? "No places on the map yet"
      : failed
        ? "Your places are still in the list"
        : inView.length === 0
          ? "None of your places are in this area"
          : `${been} been, ${inView.length - been} to try in this area`;
  return (
    <>
      <Text accessibilityRole="header" accessibilityLiveRegion="polite" weight={600} size={17}>
        {title}
      </Text>
      {failed ? null : chosen ? (
        <ChosenPlace place={chosen} />
      ) : pinned.length > 0 ? (
        <Button label="Show all my places" tone="card" height={48} onPress={onShowAll} />
      ) : null}
      {pinned.length === 0 && withoutPosition === 0 ? (
        <Text size={15} colour={colours.muted}>
          Log a visit, or add somewhere you want to try, and its pin will show here.
        </Text>
      ) : null}
      {withoutPosition > 0 ? (
        <Text size={15} colour={colours.muted}>
          {withoutPosition === 1
            ? "1 place has no position yet, so it’s only in the list."
            : `${withoutPosition} places have no position yet, so they’re only in the list.`}
        </Text>
      ) : null}
    </>
  );
}

const picture = { width: 104, height: 104, borderRadius: 22 };

function ChosenPlace({ place }: { place: Pinned }) {
  const { colours } = useTheme();
  const been = "score" in place;
  return (
    <Link href={{ pathname: "/place/[id]", params: { id: place.id } }} asChild>
      <Pressable
        accessibilityRole="button"
        style={{ flexDirection: "row", alignItems: "center", gap: 14 }}
      >
        {been ? (
          <Picture place={place} style={picture} />
        ) : (
          <Drawing kind={place.kind} style={picture} />
        )}
        <View style={{ flex: 1, gap: 6 }}>
          <Text weight={600} size={19}>
            {place.name}
          </Text>
          <Text size={15} colour={colours.muted}>
            {[place.kind, place.address].filter(Boolean).join(", ")}
          </Text>
          {been ? <ScoreCup score={place.score} /> : <WantMark />}
        </View>
      </Pressable>
    </Link>
  );
}
