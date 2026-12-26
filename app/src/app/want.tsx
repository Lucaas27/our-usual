import { useLocalSearchParams, useRouter } from "expo-router";
import { X } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { isShortMapsLink, type MapPlace, placeFromMaps, readMapsLink } from "../maps-link";
import { saveWant } from "../places";
import { useTheme } from "../theme";
import { Button, RoundButton } from "../ui/button";
import { Field } from "../ui/field";
import { ListTicks, useListTicks } from "../ui/list-ticks";
import {
  choiceFromMap,
  isTyped,
  type PlaceChoice,
  PlacePicker,
  useChosenPlace,
} from "../ui/place-picker";
import { Loading } from "../ui/place-search";
import { SharedLink } from "../ui/saw-this";
import { Text } from "../ui/text";
import { useAskBeforeClosing } from "../ui/unsaved";
import { isWebLink } from "../web-link";

export default function AddWantScreen() {
  // The last two come from another app that shared something.
  const {
    listId,
    overtureId,
    text = "",
    link: shared,
  } = useLocalSearchParams<{
    listId?: string;
    overtureId?: string;
    text?: string;
    link?: string;
  }>();
  const lists = useListTicks([], listId);
  const [choice, setChoice] = useState<PlaceChoice>(() =>
    overtureId ? choiceFromMap(overtureId) : { step: "search", text },
  );
  const [fromMaps, setFromMaps] = useState<MapPlace>();
  const mapsLink =
    isWebLink(shared) && (isShortMapsLink(shared) || readMapsLink(shared)?.position)
      ? shared
      : undefined;
  const isFinding = mapsLink !== undefined && fromMaps === undefined;
  useEffect(() => {
    if (!mapsLink) return;
    let open = true;
    void placeFromMaps(mapsLink).then(({ place: found, ...told }) => {
      if (!open) return;
      // The longest name that the search and a place by hand take.
      const name = told.name?.slice(0, 100);
      setFromMaps({ ...told, name });
      if (found) setChoice({ step: "found", place: found });
      else if (name) setChoice({ step: "search", text: name });
    });
    return () => {
      open = false;
    };
  }, [mapsLink]);
  const [note, setNote] = useState("");
  const [link, setLink] = useState(isWebLink(shared) ? shared : undefined);
  const [failed, setFailed] = useState(false);
  const [done, setDone] = useState(false);
  const { colours } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const { saved, place, missing: missingPlace } = useChosenPlace(choice);
  const elsewhere = (how: string) =>
    lists.added.length > 0 ? ` ${how} there to put it in a list.` : "";
  // Once saved, the place is on the list, but that's no problem while the screen slides away.
  const already =
    done || !saved
      ? undefined
      : "visits" in saved
        ? `You’ve already been to ${saved.name}. It’s in your Been list.${elsewhere("Edit a visit")}`
        : `${saved.name} is already on your want to try list.${elsewhere("Open it")}`;
  const missing = missingPlace ?? (already ? "Already on your list" : undefined);

  const close = () => (router.canGoBack() ? router.back() : router.replace("/"));
  const leave = useAskBeforeClosing(note.trim() !== "" || lists.isChanged || isTyped(choice), {
    title: "Throw this away?",
    text: "You haven’t saved this place. What you wrote will be gone.",
  });

  const save = () => {
    if (missing || !place || done) return;
    try {
      saveWant({ ...place, note, link, lists: lists.added });
    } catch (error) {
      console.error(error);
      setFailed(true);
      return;
    }
    setDone(true);
    leave();
    close();
  };

  // On iPhone the screen is a card that already starts below the status bar.
  const top = Platform.OS === "ios" ? 20 : insets.top + 12;
  return (
    <View style={{ flex: 1, backgroundColor: colours.background }}>
      <ScrollView
        automaticallyAdjustKeyboardInsets
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingTop: top, padding: 20, gap: 24 }}
      >
        <View
          style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}
        >
          <Text accessibilityRole="header" weight={700} size={28}>
            Want to try
          </Text>
          <RoundButton label="Close" icon={X} onPress={close} />
        </View>
        {link ? <SharedLink link={link} onRemove={() => setLink(undefined)} /> : null}
        {isFinding ? (
          <Loading text="Finding the place you shared…" />
        ) : (
          <PlacePicker
            label="Where do you want to go?"
            choice={choice}
            onChoice={setChoice}
            savedNote={already}
            shared={fromMaps}
          />
        )}
        <Field
          label="Note"
          value={note}
          onChangeText={setNote}
          placeholder="Who recommended it, or what to order"
          multiline
          maxLength={1000}
        />
        <ListTicks of="want" {...lists} />
      </ScrollView>
      <View style={{ paddingHorizontal: 20, paddingTop: 14, paddingBottom: insets.bottom + 8 }}>
        {failed ? (
          <Text accessibilityRole="alert" style={{ marginBottom: 10 }}>
            That didn’t save. Everything you typed is still here, so try again.
          </Text>
        ) : null}
        <Button
          label={missing ?? "Save place"}
          tone="ink"
          disabled={missing !== undefined}
          onPress={save}
        />
      </View>
    </View>
  );
}
