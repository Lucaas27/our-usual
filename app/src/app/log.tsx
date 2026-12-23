import { useLocalSearchParams, useRouter } from "expo-router";
import { ChevronDown, MapPin, X } from "lucide-react-native";
import { type ReactNode, useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { type Kind, kinds, sameName, saveVisit, toPence, usePlaces } from "../places";
import { useTheme } from "../theme";
import { Button, RoundButton } from "../ui/button";
import { Field } from "../ui/field";
import { PhotoPicker, useDraftPhotos } from "../ui/photo-picker";
import { Text } from "../ui/text";

const scoreRows = [
  [1, 2, 3, 4, 5],
  [6, 7, 8, 9, 10],
];

export default function LogVisitScreen() {
  const { placeId } = useLocalSearchParams<{ placeId?: string }>();
  const places = usePlaces();
  const [name, setName] = useState(() => places.find(({ id }) => id === placeId)?.name ?? "");
  const [newKind, setNewKind] = useState<Kind>();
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

  const kind = places.find((place) => sameName(place.name, name))?.kind ?? newKind;
  const pricePence = toPence(price);
  const badPrice = price.trim() !== "" && pricePence === undefined;
  const missing = !name.trim()
    ? "Add a place to save"
    : !kind
      ? "Choose what kind of place"
      : score === undefined
        ? "Pick a score to save"
        : badPrice
          ? "Check the price to save"
          : drafts.adding
            ? "Adding photos…"
            : undefined;

  const close = () => (router.canGoBack() ? router.back() : router.replace("/"));

  const save = () => {
    if (missing || !kind || score === undefined) return;
    try {
      saveVisit({
        place: { name, kind },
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
        <PlacePicker name={name} onName={setName} kind={newKind} onKind={setNewKind} />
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

/** Pick somewhere you've been, or type somewhere new and say what kind of place it is. */
function PlacePicker({
  name,
  onName,
  kind,
  onKind,
}: {
  name: string;
  onName: (name: string) => void;
  kind: Kind | undefined;
  onKind: (kind: Kind) => void;
}) {
  const places = usePlaces();
  const { colours } = useTheme();
  const known = places.find((place) => sameName(place.name, name));

  if (known) {
    return (
      <View style={[styles.place, { backgroundColor: colours.card }]}>
        <MapPin size={24} color={colours.accent} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text weight={600} size={18}>
            {known.name}
          </Text>
          <Text size={15} colour={colours.muted}>
            {known.kind}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Change place"
          hitSlop={12}
          onPress={() => onName("")}
        >
          <Text weight={600} size={15} colour={colours.accent}>
            Change
          </Text>
        </Pressable>
      </View>
    );
  }

  const typed = name.trim().toLocaleLowerCase("en-GB");
  const matches = places
    .filter((place) => place.name.toLocaleLowerCase("en-GB").includes(typed))
    .slice(0, 4);
  return (
    <View style={{ gap: 14 }}>
      <Field
        label="Where did you go?"
        value={name}
        onChangeText={onName}
        placeholder="Name of the place"
        autoCapitalize="words"
        autoCorrect={false}
        maxLength={100}
      />
      {matches.length > 0 ? (
        <View style={styles.chips}>
          {matches.map((place) => (
            <Button
              key={place.id}
              label={place.name}
              tone="card"
              height={44}
              onPress={() => onName(place.name)}
            />
          ))}
        </View>
      ) : null}
      {typed ? (
        <Section title="What kind of place?">
          <View style={styles.chips}>
            {kinds.map((option) => (
              <Button
                key={option}
                label={option}
                tone={kind === option ? "accent" : "card"}
                selected={kind === option}
                height={44}
                onPress={() => onKind(option)}
              />
            ))}
          </View>
        </Section>
      ) : null}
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
  place: {
    minHeight: 72,
    paddingVertical: 12,
    paddingHorizontal: 18,
    borderRadius: 24,
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  row: { flexDirection: "row", gap: 8 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  fold: { minHeight: 44, flexDirection: "row", alignItems: "center" },
});
