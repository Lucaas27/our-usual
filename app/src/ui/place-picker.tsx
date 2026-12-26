import { MapPin } from "lucide-react-native";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import {
  type Kind,
  type Place,
  type PlaceInfo,
  samePlace,
  usePlaces,
  useWants,
  type Want,
} from "../places";
import type { MapPlace } from "../maps-link";
import { mapStart } from "../search-area";
import type { Position } from "../squares";
import { useTheme } from "../theme";
import { recentUkPlace } from "../uk-places";
import { Button } from "./button";
import { Field } from "./field";
import { KindPicker } from "./kind-picker";
import { MapPicker } from "./map-picker";
import { PlaceSearch, TextButton } from "./place-search";
import { Text } from "./text";

/** How far someone has got with saying which place they mean. */
export type PlaceChoice =
  | { step: "search"; text: string }
  | { step: "saved"; id: string }
  | { step: "found"; place: PlaceInfo }
  | { step: "hand"; name: string; kind?: Kind; position?: Position };

/** Starts with a real place that was tapped on the map. */
export function choiceFromMap(overtureId: string): PlaceChoice {
  const found = recentUkPlace(overtureId);
  if (!found) return { step: "search", text: "" };
  const { metresAway: _, ...place } = found;
  return { step: "found", place };
}

/** Whether someone is typing the place in by hand, which a search can't bring back. */
export const isTyped = (choice: PlaceChoice) => choice.step === "hand" && choice.name.trim() !== "";

/**
 * What a choice comes to. `saved` is set when it's already on a list, and `place` once there is
 * enough to save. `missing` says what to do until then.
 */
export function useChosenPlace(choice: PlaceChoice): {
  saved?: Place | Want;
  place?: PlaceInfo;
  missing?: string;
} {
  const all = [...usePlaces(), ...useWants()];
  if (choice.step === "saved") {
    const saved = all.find(({ id }) => id === choice.id);
    return saved ? { saved, place: saved } : { missing: "Add a place to save" };
  }
  if (choice.step === "found") {
    return { saved: all.find((other) => samePlace(other, choice.place)), place: choice.place };
  }
  if (choice.step === "search" || !choice.name.trim()) return { missing: "Add a place to save" };
  const { name, kind, position } = choice;
  // The kind doesn't matter when it turns out to be somewhere already saved.
  const place = { name, kind: kind ?? "Restaurant", position };
  const saved = all.find((other) => samePlace(other, place));
  return saved || kind ? { saved, place } : { missing: "Choose what kind of place" };
}

/** Say which place: search for it, or add it by hand. */
export function PlacePicker({
  label,
  choice,
  onChoice,
  savedNote,
  shared,
}: {
  label: string;
  choice: PlaceChoice;
  onChoice: (choice: PlaceChoice) => void;
  /** Shown when the place is already on a list. */
  savedNote?: string;
  /** What a maps app said about the place, for the search and for adding it by hand. */
  shared?: MapPlace;
}) {
  const { saved } = useChosenPlace(choice);
  const search = (text = "") => onChoice({ step: "search", text });

  if (choice.step === "search" || (choice.step === "saved" && !saved)) {
    const text = choice.step === "search" ? choice.text : "";
    return (
      <PlaceSearch
        label={label}
        text={text}
        shared={shared?.position}
        onText={search}
        onPick={(place, known) =>
          onChoice(known ? { step: "saved", id: known.id } : { step: "found", place })
        }
        onHand={() =>
          onChoice({
            step: "hand",
            name: text.trim(),
            // Only while it is still about that place.
            position: text.trim() && text.trim() === shared?.name ? shared.position : undefined,
          })
        }
      />
    );
  }

  if (choice.step === "hand") {
    return (
      <ByHand
        choice={choice}
        onChoice={onChoice}
        saved={saved}
        savedNote={savedNote}
        onSearch={() => search(choice.name)}
      />
    );
  }

  const place = choice.step === "found" ? choice.place : saved!;
  return (
    <View style={{ gap: 14 }}>
      <PlaceCard
        place={place}
        onChange={() => search()}
        onKind={
          choice.step === "found" && !saved
            ? (kind) => onChoice({ step: "found", place: { ...choice.place, kind } })
            : undefined
        }
      />
      {saved && savedNote ? <Text size={15}>{savedNote}</Text> : null}
    </View>
  );
}

function PlaceCard({
  place,
  onChange,
  onKind,
}: {
  place: PlaceInfo;
  onChange: () => void;
  onKind?: (kind: Kind) => void;
}) {
  const [changingKind, setChangingKind] = useState(false);
  const { colours } = useTheme();
  return (
    <>
      <View style={[styles.place, { backgroundColor: colours.card }]}>
        <MapPin size={24} color={colours.accent} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text weight={600} size={18}>
            {place.name}
          </Text>
          <Text size={15} colour={colours.muted}>
            {[place.kind, place.address].filter(Boolean).join(", ")}
          </Text>
        </View>
        <TextButton label="Change" accessibilityLabel="Change place" onPress={onChange} />
      </View>
      {!onKind ? null : changingKind ? (
        <KindPicker kind={place.kind} onKind={onKind} />
      ) : (
        <View style={{ alignSelf: "flex-start" }}>
          <TextButton
            label={`Not right? Change “${place.kind}”`}
            onPress={() => setChangingKind(true)}
          />
        </View>
      )}
    </>
  );
}

function ByHand({
  choice,
  onChoice,
  saved,
  savedNote,
  onSearch,
}: {
  choice: Extract<PlaceChoice, { step: "hand" }>;
  onChoice: (choice: PlaceChoice) => void;
  saved?: Place | Want;
  savedNote?: string;
  onSearch: () => void;
}) {
  const [placingPin, setPlacingPin] = useState(false);
  const { colours } = useTheme();
  const { position } = choice;
  return (
    <View style={{ gap: 18 }}>
      <Field
        label="Name of the place"
        value={choice.name}
        onChangeText={(name) => onChoice({ ...choice, name })}
        autoCapitalize="words"
        autoCorrect={false}
        maxLength={100}
        problem={saved ? savedNote : undefined}
      />
      {saved ? null : (
        <KindPicker kind={choice.kind} onKind={(kind) => onChoice({ ...choice, kind })} />
      )}
      {saved?.position ? null : (
        <View style={{ gap: 6 }}>
          <Text weight={600} size={17}>
            Where is it?
          </Text>
          <Text size={15} colour={colours.muted}>
            {position
              ? "Its pin is saved with it."
              : "Add a pin to see it on the map. You can skip this."}
          </Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 18 }}>
            <Button
              label={position ? "Move the pin" : "Add a pin"}
              icon={MapPin}
              tone="card"
              height={44}
              onPress={() => setPlacingPin(true)}
            />
            {position ? (
              <TextButton
                label="Remove the pin"
                onPress={() => onChoice({ ...choice, position: undefined })}
              />
            ) : null}
          </View>
        </View>
      )}
      <View style={{ alignSelf: "flex-start" }}>
        <TextButton label="Search instead" onPress={onSearch} />
      </View>
      {placingPin ? (
        <MapPicker
          title="Where is it?"
          hint="Move the map until the pin is on the place."
          action="Put the pin here"
          moveFirst={position ? undefined : "Move the map to the place"}
          start={position ?? mapStart()}
          zoom={position ? 16 : 13}
          onPick={(next) => {
            setPlacingPin(false);
            onChoice({ ...choice, position: next });
          }}
          onClose={() => setPlacingPin(false)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  place: {
    minHeight: 72,
    paddingVertical: 12,
    paddingHorizontal: 18,
    borderRadius: 24,
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
});
