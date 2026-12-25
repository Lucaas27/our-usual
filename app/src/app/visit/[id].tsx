import { useLocalSearchParams, useRouter } from "expo-router";
import { useRef, useState } from "react";
import { Alert, Pressable, StyleSheet, View } from "react-native";
import { photoUri } from "../../photos";
import {
  changeKind,
  changeVisit,
  deleteVisit,
  type Place,
  usePlaces,
  type Visit,
} from "../../places";
import { useTheme } from "../../theme";
import { Button } from "../../ui/button";
import { Text } from "../../ui/text";
import { useAskBeforeClosing } from "../../ui/unsaved";
import { useVisitDraft, VisitForm } from "../../ui/visit-form";

/** Change or delete a visit. */
export default function VisitScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colours } = useTheme();
  const router = useRouter();
  const places = usePlaces();
  // As it was when the screen opened, so that it stays put while closing after a delete.
  const [opened] = useState(() => {
    const place = places.find(({ visits }) => visits.some((visit) => visit.id === id));
    const visit = place?.visits.find((candidate) => candidate.id === id);
    return place && visit ? { place, visit } : undefined;
  });
  const close = () => (router.canGoBack() ? router.back() : router.replace("/"));
  if (opened) return <EditVisit {...opened} onClose={close} />;
  return (
    <View style={[styles.missing, { backgroundColor: colours.background }]}>
      <Text accessibilityRole="header" weight={600} size={24}>
        This visit isn’t on your list
      </Text>
      <Button label="Close" tone="card" onPress={close} />
    </View>
  );
}

function EditVisit({ place, visit, onClose }: { place: Place; visit: Visit; onClose: () => void }) {
  const draft = useVisitDraft(visit);
  const [kind, setKind] = useState(place.kind);
  const [failed, setFailed] = useState(false);
  const { colours } = useTheme();
  const router = useRouter();

  const leave = useAskBeforeClosing(draft.hasWork || kind !== place.kind, {
    title: "Throw your changes away?",
    text: "You haven’t saved them. The visit stays as it was before.",
  });

  // A second tap can arrive before the screen has closed.
  const saved = useRef(false);
  const save = () => {
    if (saved.current || draft.missing || draft.score === undefined) return;
    const { photos } = draft.photos;
    const before = visit.photos.map(photoUri);
    try {
      changeKind(place.id, kind);
      changeVisit(visit.id, {
        ...draft.details,
        score: draft.score,
        removedPhotos: visit.photos.filter((name) => !photos.includes(photoUri(name))),
        newPhotos: photos.filter((uri) => !before.includes(uri)),
        addedLists: draft.lists.added,
        removedLists: draft.lists.removed,
      });
    } catch (error) {
      console.error(error);
      setFailed(true);
      return;
    }
    saved.current = true;
    leave();
    onClose();
  };

  const isOnly = place.visits.length === 1;
  const remove = () => {
    try {
      deleteVisit(visit.id);
    } catch (error) {
      console.error(error);
      Alert.alert("That didn’t work", "Your visit is still saved, so try again.");
      return;
    }
    leave();
    // With its only visit gone, the place's own page has nothing left to show.
    if (isOnly) router.dismissTo("/");
    else onClose();
  };
  const confirm = () => {
    const lost = visit.photos.length > 0 ? "The visit and its photos" : "The visit";
    const last = isOnly ? ` It’s your only one, so ${place.name} will come off your list.` : "";
    Alert.alert("Delete this visit?", `${lost} can’t be brought back.${last}`, [
      { text: "Keep it", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: remove },
    ]);
  };

  return (
    <VisitForm
      draft={draft}
      place={{ ...place, kind }}
      onKind={setKind}
      subtitle="Editing your visit"
      onClose={onClose}
      action="Save changes"
      onSave={save}
      failed={failed}
    >
      <Pressable accessibilityRole="button" onPress={confirm} style={styles.delete}>
        <Text weight={600} colour={colours.danger}>
          Delete visit
        </Text>
      </Pressable>
    </VisitForm>
  );
}

const styles = StyleSheet.create({
  missing: { flex: 1, justifyContent: "center", padding: 20, gap: 20 },
  delete: { minHeight: 48, alignItems: "center", justifyContent: "center" },
});
