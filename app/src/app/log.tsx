import { useLocalSearchParams, useRouter } from "expo-router";
import { X } from "lucide-react-native";
import { useRef, useState } from "react";
import { Platform, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { draftFrom, type Start, startOf } from "../draft";
import { readListContent } from "../lists";
import { changeKind, type Kind, saveVisit } from "../places";
import { useTheme } from "../theme";
import { Button, RoundButton } from "../ui/button";
import {
  choiceFromMap,
  isTyped,
  type PlaceChoice,
  PlacePicker,
  useChosenPlace,
} from "../ui/place-picker";
import { Text } from "../ui/text";
import { useAskBeforeClosing, useKeptDraft } from "../ui/unsaved";
import { useVisitDraft, VisitForm } from "../ui/visit-form";

function firstChoice({ placeId, overtureId, listId, from, entry }: Start): PlaceChoice {
  if (placeId) return { step: "saved", id: placeId };
  if (overtureId) return choiceFromMap(overtureId);
  const entries = (listId && readListContent(listId)?.entries) || [];
  const place = entries.find(({ id, personId }) => id === entry && personId === from)?.place;
  // Someone who already has this place gets another visit to their own. See `useChosenPlace`.
  return place ? { step: "found", place } : { step: "search", text: "" };
}

export default function LogVisitScreen() {
  const start = useLocalSearchParams<Start>();
  const [kept] = useState(() => draftFrom(start));
  const [choice, setChoice] = useState(() => kept?.choice ?? firstChoice(start));
  const chosen = useChosenPlace(choice);
  // Kept here, so that changing the place loses nothing else.
  const draft = useVisitDraft(undefined, { fromList: start.listId, kept: kept?.visit });
  /** Another kind for a place that is already saved, kept until the visit is. */
  const [newKind, setNewKind] = useState<{ id: string; kind: Kind } | undefined>(kept?.newKind);
  const [failed, setFailed] = useState(false);
  const router = useRouter();
  const close = () => (router.canGoBack() ? router.back() : router.replace("/"));

  const hasWork = draft.hasWork || newKind !== undefined || isTyped(choice);
  const forget = useKeptDraft(
    hasWork
      ? {
          start: startOf(start),
          choice,
          placeName: chosen.place?.name,
          newKind,
          visit: draft.written,
        }
      : undefined,
  );
  const leave = useAskBeforeClosing(hasWork, {
    title: "Throw this visit away?",
    text: "You haven’t saved it. What you wrote and the photos you added will be gone.",
    onThrow: forget,
  });

  // A second tap can arrive before the screen has closed.
  const saved = useRef(false);
  const save = () => {
    if (saved.current || draft.missing || !chosen.place || draft.score === undefined) return;
    try {
      if (newKind && newKind.id === chosen.saved?.id) changeKind(newKind.id, newKind.kind);
      saveVisit({
        ...draft.details,
        // By hand, the pin may be new even when the place isn't.
        place: choice.step === "saved" ? { id: choice.id } : chosen.place,
        score: draft.score,
        photos: draft.photos.photos,
        lists: draft.lists.added,
      });
    } catch (error) {
      console.error(error);
      setFailed(true);
      return;
    }
    saved.current = true;
    forget();
    leave();
    close();
  };

  if (!chosen.place || choice.step === "search" || choice.step === "hand") {
    return (
      <WhichPlace
        choice={choice}
        onChoice={setChoice}
        missing={chosen.missing}
        onUse={() => chosen.place && setChoice({ step: "found", place: chosen.place })}
        onClose={close}
      />
    );
  }

  const { saved: known } = chosen;
  const place = known
    ? { ...known, kind: newKind?.id === known.id ? newKind.kind : known.kind }
    : chosen.place;
  const isNew = choice.step === "found" && !chosen.saved;
  return (
    <VisitForm
      draft={draft}
      place={place}
      subtitle={place.address}
      onKind={(kind) =>
        known
          ? setNewKind({ id: known.id, kind })
          : setChoice({ step: "found", place: { ...place, kind } })
      }
      onChangePlace={() => {
        setChoice(
          isNew && !place.overtureId ? { step: "hand", ...place } : { step: "search", text: "" },
        );
      }}
      onClose={close}
      action="Save visit"
      onSave={save}
      failed={failed}
    />
  );
}

/** The first step, unless the visit starts from a place's own page. */
function WhichPlace({
  choice,
  onChoice,
  missing,
  onUse,
  onClose,
}: {
  choice: PlaceChoice;
  onChoice: (choice: PlaceChoice) => void;
  missing: string | undefined;
  onUse: () => void;
  onClose: () => void;
}) {
  const { colours } = useTheme();
  const insets = useSafeAreaInsets();
  // On iPhone the screen is a card that already starts below the status bar.
  const top = Platform.OS === "ios" ? 20 : insets.top + 12;
  return (
    <View style={{ flex: 1, backgroundColor: colours.background }}>
      <ScrollView
        automaticallyAdjustKeyboardInsets
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 20, paddingTop: top, gap: 24 }}
      >
        <View style={styles.header}>
          <Text accessibilityRole="header" weight={600} size={28}>
            Log a visit
          </Text>
          <RoundButton label="Close" icon={X} onPress={onClose} />
        </View>
        <PlacePicker
          label="Where did you go?"
          choice={choice}
          onChoice={onChoice}
          savedNote="This is already on your list, so the visit will be added to it."
        />
      </ScrollView>
      {choice.step === "hand" ? (
        <View style={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 8 }}>
          <Button
            label={missing ?? "Next"}
            tone={missing ? "card" : "accent"}
            disabled={missing !== undefined}
            onPress={onUse}
            style={{ borderRadius: 18 }}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
});
