import Constants from "expo-constants";
import { useFocusEffect, useRouter } from "expo-router";
import { ArrowUpRight, ChevronRight } from "lucide-react-native";
import { type ReactNode, useCallback, useState } from "react";
import { Alert, Linking, Pressable, StyleSheet, Switch, View } from "react-native";
import { useProfile } from "../account";
import { type Status, useStatus } from "../outbox";
import { countOf, useTotals } from "../places";
import { readBlocked } from "../safety";
import { serverAddress } from "../server";
import { deleteEverything, isAllSaved, signOutAndClear } from "../sync";
import { useTheme } from "../theme";
import { Button } from "../ui/button";
import { SettingsGroup, SettingsPage } from "../ui/settings-page";
import { Sheet } from "../ui/sheet";
import { Text } from "../ui/text";
import { useWork } from "../ui/work";

const contact = "tastediary@lucasgomes.dev";

/** What isn't about the person: the look, what the app is made of, and leaving. */
export default function SettingsScreen() {
  const { colours, isDark, setLook } = useTheme();
  const router = useRouter();
  const profile = useProfile();
  const { visits, photos } = useTotals();
  const { busy, problem, run } = useWork();
  const status = useStatus();
  const [isDeleting, setDeleting] = useState(false);
  const blocked = useBlockedCount(profile?.id);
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

  const write = () =>
    Linking.openURL(`mailto:${contact}`).catch(() =>
      // A phone without a mail app can't open it.
      Alert.alert("Write to us", `Send an email to ${contact}`, undefined, {
        userInterfaceStyle: isDark ? "dark" : "light",
      }),
    );

  return (
    <>
      <SettingsPage title="Settings" backTo="/profile">
        {problem ? (
          <Text accessibilityRole="alert" weight={600}>
            {problem}
          </Text>
        ) : null}
        <SettingsGroup>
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
          {profile ? (
            <Row label="Blocked people" onPress={() => router.push("/blocked")}>
              <View style={styles.value}>
                {blocked ? <Text colour={colours.muted}>{blocked}</Text> : null}
                <ChevronRight size={18} color={colours.muted} />
              </View>
            </Row>
          ) : null}
        </SettingsGroup>
        <SettingsGroup>
          <Row label="Contact us" onPress={() => void write()}>
            <ArrowUpRight size={18} color={colours.muted} />
          </Row>
          <Row
            label="Privacy policy"
            onPress={() => void Linking.openURL(`${serverAddress}/privacy`)}
          >
            <ArrowUpRight size={18} color={colours.muted} />
          </Row>
          <Row label="Map and data credits" onPress={() => router.push("/credits")}>
            <ChevronRight size={18} color={colours.muted} />
          </Row>
          <View accessible style={styles.row}>
            <Text weight={500}>Version</Text>
            <Text colour={colours.muted}>{Constants.expoConfig?.version}</Text>
          </View>
        </SettingsGroup>
        {profile ? (
          <>
            <SettingsGroup>
              <Row label="Sign out" disabled={busy} onPress={askToSignOut} />
            </SettingsGroup>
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
      </SettingsPage>
      {isDeleting ? (
        <DeleteSheet
          what={`${countOf(visits, "visit")} and ${countOf(photos, "photo")}`}
          isWithApple={profile?.signIns.includes("apple") ?? false}
          onClose={() => setDeleting(false)}
          onDeleted={toProfile}
        />
      ) : null}
    </>
  );
}

/** How many people someone blocked. Undefined until the server says, or without signal. */
function useBlockedCount(me?: string) {
  const [count, setCount] = useState<number>();
  useFocusEffect(
    useCallback(() => {
      if (!me) return;
      readBlocked().then(
        (people) => setCount(people.length),
        () => undefined,
      );
    }, [me]),
  );
  return count;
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
