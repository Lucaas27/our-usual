import { useRouter } from "expo-router";
import { Bookmark, Plus } from "lucide-react-native";
import { View } from "react-native";
import { countOf } from "../places";
import { useTheme } from "../theme";
import type { UkPlace } from "../uk-places";
import { Button } from "./button";
import type { Pinned } from "./places-map";
import { Text } from "./text";

/** What's under the map: the place whose pin is chosen, or why there isn't one. */
export function MapSummary({
  hasPins,
  hasOthers,
  chosen,
  withoutPosition,
  failed,
  onShowAll,
}: {
  hasPins: boolean;
  /** Whether there are other places in view to tap. */
  hasOthers: boolean;
  chosen?: Pinned | UkPlace;
  withoutPosition: number;
  failed: boolean;
  onShowAll: () => void;
}) {
  const { colours } = useTheme();
  return (
    <View style={{ gap: 14, alignItems: "center" }}>
      {chosen ? (
        <ChosenPlace key={"id" in chosen ? chosen.id : chosen.overtureId} place={chosen} />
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
      {!chosen && hasOthers && !failed ? (
        <Text colour={colours.muted} style={{ textAlign: "center" }}>
          Tap any place to log a visit, or to save it for later.
        </Text>
      ) : null}
      {!chosen && hasPins && !failed ? (
        <Button
          label="Show all my places"
          tone="card"
          height={48}
          onPress={onShowAll}
          style={{ borderRadius: 14 }}
        />
      ) : null}
      {!chosen && !hasPins && !hasOthers && withoutPosition === 0 ? (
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

function ChosenPlace({ place }: { place: Pinned | UkPlace }) {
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
      {"id" in place ? (
        <Button
          label={
            "visits" in place
              ? `See your ${countOf(place.visits.length, "visit")}`
              : "See this place"
          }
          tone="card"
          height={46}
          style={{ borderRadius: 14, paddingHorizontal: 22 }}
          onPress={() => router.push({ pathname: "/place/[id]", params: { id: place.id } })}
        />
      ) : (
        <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 10 }}>
          <Button
            label="Log a visit here"
            icon={Plus}
            height={46}
            style={{ borderRadius: 14 }}
            onPress={() =>
              router.push({ pathname: "/log", params: { overtureId: place.overtureId } })
            }
          />
          <Button
            label="Want to try"
            icon={Bookmark}
            tone="highlight"
            height={46}
            style={{ borderRadius: 14 }}
            onPress={() =>
              router.push({ pathname: "/want", params: { overtureId: place.overtureId } })
            }
          />
        </View>
      )}
    </>
  );
}
