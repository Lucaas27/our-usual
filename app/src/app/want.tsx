import { useRouter } from "expo-router";
import { X } from "lucide-react-native";
import { useState } from "react";
import { Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { type Kind, sameName, saveWant, usePlaces, useWants } from "../places";
import { useTheme } from "../theme";
import { Button, RoundButton } from "../ui/button";
import { Field } from "../ui/field";
import { KindPicker } from "../ui/kind-picker";
import { Text } from "../ui/text";

export default function AddWantScreen() {
  const [name, setName] = useState("");
  const [kind, setKind] = useState<Kind>();
  const [note, setNote] = useState("");
  const [failed, setFailed] = useState(false);
  const [done, setDone] = useState(false);
  const { colours } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const been = usePlaces().find((place) => sameName(place.name, name));
  const wanted = useWants().find((place) => sameName(place.name, name));
  // Once saved, the place is on the list, but that's no problem while the screen slides away.
  const already = done
    ? undefined
    : been
      ? `You’ve already been to ${been.name}. It’s in your Been list.`
      : wanted
        ? `${wanted.name} is already on your want to try list.`
        : undefined;
  const missing = !name.trim()
    ? "Add a place to save"
    : already
      ? "Already on your list"
      : !kind
        ? "Choose what kind of place"
        : undefined;

  const close = () => (router.canGoBack() ? router.back() : router.replace("/"));

  const save = () => {
    if (missing || !kind || done) return;
    try {
      saveWant({ name, kind, note });
    } catch (error) {
      console.error(error);
      setFailed(true);
      return;
    }
    setDone(true);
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
        <Field
          label="Where do you want to go?"
          value={name}
          onChangeText={setName}
          placeholder="Name of the place"
          autoCapitalize="words"
          autoCorrect={false}
          maxLength={100}
          problem={already}
        />
        <KindPicker kind={kind} onKind={setKind} />
        <Field
          label="Note"
          value={note}
          onChangeText={setNote}
          placeholder="Who recommended it, or what to order"
          multiline
          maxLength={1000}
        />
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
