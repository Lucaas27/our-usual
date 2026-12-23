import { useRouter } from "expo-router";
import { View } from "react-native";
import { countOf } from "../places";
import { useTheme } from "../theme";
import { Button } from "./button";
import type { Pinned } from "./places-map";
import { Text } from "./text";

/** What's under the map: the place whose pin is chosen, or why there isn't one. */
export function MapSummary({
  hasPins,
  chosen,
  withoutPosition,
  failed,
  onShowAll,
}: {
  hasPins: boolean;
  chosen?: Pinned;
  withoutPosition: number;
  failed: boolean;
  onShowAll: () => void;
}) {
  const { colours } = useTheme();
  return (
    <View style={{ gap: 14, alignItems: "center" }}>
      {chosen ? (
        <ChosenPlace place={chosen} />
      ) : (
        <Text
          accessibilityRole="header"
          accessibilityLiveRegion="polite"
          weight={600}
          size={20}
          style={{ textAlign: "center" }}
        >
          {!hasPins
            ? "No places on the map yet"
            : failed
              ? "Your places are still in the list"
              : "None of your places are in this area"}
        </Text>
      )}
      {!chosen && hasPins && !failed ? (
        <Button
          label="Show all my places"
          tone="card"
          height={48}
          onPress={onShowAll}
          style={{ borderRadius: 14 }}
        />
      ) : null}
      {!hasPins && withoutPosition === 0 ? (
        <Text size={15} colour={colours.muted} style={{ textAlign: "center" }}>
          Log a visit, or add somewhere you want to try, and its pin will show here.
        </Text>
      ) : null}
      {withoutPosition > 0 ? (
        <Text size={14} colour={colours.muted} style={{ textAlign: "center" }}>
          {withoutPosition === 1
            ? "1 place has no position yet, so it’s only in the list."
            : `${withoutPosition} places have no position yet, so they’re only in the list.`}
        </Text>
      ) : null}
    </View>
  );
}

function ChosenPlace({ place }: { place: Pinned }) {
  const { colours } = useTheme();
  const router = useRouter();
  return (
    <>
      <View accessibilityLiveRegion="polite" style={{ gap: 4 }}>
        <Text accessibilityRole="header" weight={600} size={28} style={{ textAlign: "center" }}>
          {place.name}
        </Text>
        <Text colour={colours.muted} style={{ textAlign: "center" }}>
          {[place.kind, place.address].filter(Boolean).join(", ")}
        </Text>
      </View>
      <Button
        label={
          "visits" in place ? `See your ${countOf(place.visits.length, "visit")}` : "See this place"
        }
        tone="card"
        height={46}
        style={{ borderRadius: 14, paddingHorizontal: 22 }}
        onPress={() => router.push({ pathname: "/place/[id]", params: { id: place.id } })}
      />
    </>
  );
}
