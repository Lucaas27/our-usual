import Constants from "expo-constants";
import { useRouter } from "expo-router";
import { ChevronLeft, ChevronRight } from "lucide-react-native";
import { Children, type ReactNode, useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Switch, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useProfile } from "../account";
import { type Status, useStatus } from "../outbox";
import { countOf, useTotals } from "../places";
import { deleteEverything, isAllSaved, signOutAndClear } from "../sync";
import { useTheme } from "../theme";
import { Button, RoundButton } from "../ui/button";
import { Sheet } from "../ui/sheet";
import { Text } from "../ui/text";
import { useWork } from "../ui/work";

/** What isn't about the person: the look, what the app is made of, and leaving. */
export default function SettingsScreen() {
  const { colours, isDark, setLook } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const profile = useProfile();
  const { visits, photos } = useTotals();
  const { busy, problem, run } = useWork();
  const status = useStatus();
  const [isDeleting, setDeleting] = useState(false);
  const toProfile = () => router.dismissTo("/profile");

  const askToSignOut = () =>
    Alert.alert(
      isAllSaved(status) ? "Sign out?" : "Sign out and lose what isn’t saved?",
      isAllSaved(status)
        ? "Your diary leaves this phone. It stays in your account, and comes back when you sign in."
        : `Your account doesn’t have ${waiting(status)} yet, and signing out deletes them from this phone.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Sign out",
          style: "destructive",
          onPress: () =>
            run(async () => {
              await signOutAndClear();
              toProfile();
            }),
        },
      ],
      { userInterfaceStyle: isDark ? "dark" : "light" },
    );

  return (
    <View style={{ flex: 1, backgroundColor: colours.background }}>
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={[
          styles.body,
          { paddingTop: insets.top + 4, paddingBottom: insets.bottom + 24 },
        ]}
      >
        <RoundButton
          label="Back"
          icon={ChevronLeft}
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/profile"))}
        />
        <Text accessibilityRole="header" weight={600} size={30} style={{ lineHeight: 36 }}>
          Settings
        </Text>
        {problem ? (
          <Text accessibilityRole="alert" weight={600}>
            {problem}
          </Text>
        ) : null}
        <Group>
          {profile ? (
            <Row label="Name and photo" onPress={() => router.push("/name")}>
              <View style={styles.value}>
                <Text colour={colours.muted} numberOfLines={1} style={{ flexShrink: 1 }}>
                  {profile.name}
                </Text>
                <ChevronRight size={18} color={colours.muted} />
              </View>
            </Row>
          ) : null}
          <View style={styles.row}>
            <Text weight={500}>Dark mode</Text>
            <Switch
              accessibilityLabel="Dark mode"
              value={isDark}
              onValueChange={(on) => setLook(on ? "dark" : "light")}
              trackColor={{ true: colours.accent, false: colours.saucer }}
              ios_backgroundColor={colours.saucer}
              style={{ alignSelf: "center" }}
            />
          </View>
        </Group>
        <Group>
          <Row label="Map and data credits" onPress={() => router.push("/credits")}>
            <ChevronRight size={18} color={colours.muted} />
          </Row>
          <View accessible style={styles.row}>
            <Text weight={500}>Version</Text>
            <Text colour={colours.muted}>{Constants.expoConfig?.version}</Text>
          </View>
        </Group>
        {profile ? (
          <>
            <Group>
              <Row label="Sign out" disabled={busy} onPress={askToSignOut} />
            </Group>
            {/* At the foot of the page, well away from signing out. */}
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => setDeleting(true)}
              style={({ pressed }) => [styles.remove, { opacity: busy ? 0.5 : pressed ? 0.8 : 1 }]}
            >
              <Text weight={500} colour={colours.danger}>
                Delete account
              </Text>
            </Pressable>
          </>
        ) : null}
      </ScrollView>
      {isDeleting ? (
        <DeleteSheet
          what={`${countOf(visits, "visit")} and ${countOf(photos, "photo")}`}
          isWithApple={profile?.signIns.includes("apple") ?? false}
          onClose={() => setDeleting(false)}
          onDeleted={toProfile}
        />
      ) : null}
    </View>
  );
}

/** Rows on one card, with a line between them. */
function Group({ children }: { children: ReactNode }) {
  const { colours } = useTheme();
  return (
    <View style={[styles.group, { backgroundColor: colours.card }]}>
      {Children.toArray(children).map((row, index) => (
        <View key={index} style={index > 0 && { borderTopWidth: 1, borderColor: colours.saucer }}>
          {row}
        </View>
      ))}
    </View>
  );
}

function DeleteSheet({
  what,
  isWithApple,
  onClose,
  onDeleted,
}: {
  what: string;
  isWithApple: boolean;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const { colours } = useTheme();
  const { busy, problem, run } = useWork();
  const remove = () =>
    run(async () => {
      if (!(await deleteEverything())) return;
      onClose();
      onDeleted();
    });
  return (
    <Sheet
      title="Delete your account?"
      // Once it has started, there is no going back.
      onClose={busy ? () => undefined : onClose}
      footer={
        <View style={{ gap: 6 }}>
          <Button
            label={busy ? "Deleting…" : "Delete everything"}
            tone="danger"
            disabled={busy}
            onPress={remove}
            style={{ borderRadius: 18 }}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: busy }}
            disabled={busy}
            onPress={onClose}
            style={[styles.keep, { opacity: busy ? 0.5 : 1 }]}
          >
            <Text weight={600}>Keep my account</Text>
          </Pressable>
        </View>
      }
    >
      <Text colour={colours.muted} style={{ lineHeight: 24 }}>
        This erases your {what} from your account and from this phone. Nobody can bring them back,
        including us.{isWithApple ? " Apple will ask you to confirm." : ""}
      </Text>
      <Text colour={colours.muted} style={{ lineHeight: 24 }}>
        Lists you made are deleted for everyone in them. Your visits and comments leave other
        people’s lists.
      </Text>
      {problem ? (
        <Text accessibilityRole="alert" weight={600}>
          {problem}
        </Text>
      ) : null}
    </Sheet>
  );
}

/** What the account doesn't have yet, in words. */
const waiting = ({ unsent, photosToSend }: Status) =>
  [unsent > 0 && countOf(unsent, "change"), photosToSend > 0 && countOf(photosToSend, "photo")]
    .filter(Boolean)
    .join(" and ");

function Row({
  label,
  disabled,
  onPress,
  children,
}: {
  label: string;
  disabled?: boolean;
  onPress: () => void;
  children?: ReactNode;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.row, { opacity: disabled ? 0.5 : pressed ? 0.8 : 1 }]}
    >
      <Text weight={500} style={{ flexShrink: 1 }}>
        {label}
      </Text>
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  body: { flexGrow: 1, gap: 16, paddingHorizontal: 20 },
  group: { borderRadius: 22, paddingHorizontal: 16 },
  row: {
    minHeight: 56,
    paddingVertical: 6,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  value: { flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1 },
  remove: {
    minHeight: 48,
    marginTop: "auto",
    alignItems: "center",
    justifyContent: "center",
  },
  keep: { minHeight: 48, alignItems: "center", justifyContent: "center" },
});
