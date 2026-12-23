import { useLocalSearchParams, useRouter } from "expo-router";
import { ChevronDown, X } from "lucide-react-native";
import { type ReactNode, useRef, useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { saveVisit, toPence } from "../places";
import { useTheme } from "../theme";
import { Button, RoundButton } from "../ui/button";
import { Field } from "../ui/field";
import { PhotoPicker, useDraftPhotos } from "../ui/photo-picker";
import { type PlaceChoice, PlacePicker, useChosenPlace } from "../ui/place-picker";
import { Text } from "../ui/text";

const scoreRows = [
  [1, 2, 3, 4, 5],
  [6, 7, 8, 9, 10],
];

export default function LogVisitScreen() {
  const { placeId } = useLocalSearchParams<{ placeId?: string }>();
  const [choice, setChoice] = useState<PlaceChoice>(
    placeId ? { step: "saved", id: placeId } : { step: "search", text: "" },
  );
  const chosen = useChosenPlace(choice);
  const [score, setScore] = useState<number>();
  const [wouldGoBack, setWouldGoBack] = useState<boolean>();
  const drafts = useDraftPhotos();
  const [showExtras, setShowExtras] = useState(false);
  const [had, setHad] = useState("");
  const [price, setPrice] = useState("");
  const [note, setNote] = useState("");
  const [failed, setFailed] = useState(false);
  const { colours } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const pricePence = toPence(price);
  const badPrice = price.trim() !== "" && pricePence === undefined;
  const missing =
    chosen.missing ??
    (score === undefined
      ? "Pick a score to save"
      : badPrice
        ? "Check the price to save"
        : drafts.adding
          ? "Adding photos…"
          : undefined);

  const close = () => (router.canGoBack() ? router.back() : router.replace("/"));

  // A second tap can arrive before the screen has closed.
  const saved = useRef(false);
  const save = () => {
    if (saved.current || missing || !chosen.place || score === undefined) return;
    try {
      saveVisit({
        // By hand, the pin may be new even when the place isn't.
        place: choice.step === "saved" ? { id: choice.id } : chosen.place,
        score,
        wouldGoBack,
        had,
        pricePence,
        note,
        photos: drafts.photos,
      });
    } catch (error) {
      console.error(error);
      setFailed(true);
      return;
    }
    saved.current = true;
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
        <View style={styles.header}>
          <Text accessibilityRole="header" weight={700} size={28}>
            Log a visit
          </Text>
          <RoundButton label="Close" icon={X} onPress={close} />
        </View>
        <PlacePicker
          label="Where did you go?"
          choice={choice}
          onChoice={setChoice}
          savedNote={
            choice.step === "hand"
              ? "This is already on your list, so the visit will be added to it."
              : undefined
          }
        />
        <Section title="How was it?">
          <View style={{ gap: 8 }}>
            {scoreRows.map((row) => (
              <View key={row[0]} style={styles.row}>
                {row.map((value) => (
                  <Choice
                    key={value}
                    label={String(value)}
                    selected={score === value}
                    onPress={() => setScore(value)}
                  />
                ))}
              </View>
            ))}
          </View>
        </Section>
        <Section title="Photos">
          <PhotoPicker {...drafts} />
        </Section>
        <Section title="Would you go back?">
          <View style={styles.row}>
            {[true, false].map((value) => (
              <Choice
                key={String(value)}
                label={value ? "Yes" : "No"}
                selected={wouldGoBack === value}
                onPress={() => setWouldGoBack(wouldGoBack === value ? undefined : value)}
              />
            ))}
          </View>
        </Section>
        {showExtras ? (
          <>
            <Field
              label="What did you have?"
              value={had}
              onChangeText={setHad}
              autoCapitalize="sentences"
              maxLength={200}
            />
            <Field
              label="Price"
              value={price}
              onChangeText={setPrice}
              keyboardType="decimal-pad"
              placeholder="£"
              problem={badPrice ? "Use a price like 12.50" : undefined}
            />
            <Field label="Note" value={note} onChangeText={setNote} multiline maxLength={1000} />
          </>
        ) : (
          <Pressable
            accessibilityRole="button"
            onPress={() => setShowExtras(true)}
            style={styles.fold}
          >
            <Text weight={500} colour={colours.muted} style={{ flex: 1 }}>
              Add what you had, price or a note
            </Text>
            <ChevronDown size={20} color={colours.muted} />
          </Pressable>
        )}
      </ScrollView>
      <View style={{ paddingHorizontal: 20, paddingTop: 14, paddingBottom: insets.bottom + 8 }}>
        {failed ? (
          <Text accessibilityRole="alert" style={{ marginBottom: 10 }}>
            That didn’t save. Everything you typed is still here, so try again.
          </Text>
        ) : null}
        <Button
          label={missing ?? "Save visit"}
          tone="ink"
          disabled={missing !== undefined}
          onPress={save}
        />
      </View>
    </View>
  );
}

function Choice({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Button
      label={label}
      height={52}
      tone={selected ? "accent" : "card"}
      selected={selected}
      onPress={onPress}
      style={{ flex: 1, paddingHorizontal: 4 }}
    />
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: 10 }}>
      <Text accessibilityRole="header" weight={600} size={17}>
        {title}
      </Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  row: { flexDirection: "row", gap: 8 },
  fold: { minHeight: 44, flexDirection: "row", alignItems: "center" },
});
