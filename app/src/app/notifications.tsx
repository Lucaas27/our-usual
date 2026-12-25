import { useEffect, useState } from "react";
import { AppState, Linking, StyleSheet, Switch, View } from "react-native";
import { useProfile } from "../account";
import { isAllowed, readWanted, saveWanted, type Wanted } from "../notices";
import { useTheme } from "../theme";
import { Button } from "../ui/button";
import { ListsNeedAccount } from "../ui/lists-need-account";
import { SettingsGroup, SettingsPage } from "../ui/settings-page";
import { Text } from "../ui/text";
import { useWork } from "../ui/work";

const kinds: { kind: keyof Wanted; label: string; about: string }[] = [
  { kind: "invitations", label: "Invitations", about: "Someone asks you into a list" },
  { kind: "comments", label: "Comments", about: "On your visits, or after yours" },
  { kind: "reactions", label: "Reactions", about: "On your visits" },
];

/** Which notifications this phone gets. The iPhone asks for permission at the first one. */
export default function NotificationsScreen() {
  const { colours } = useTheme();
  const me = useProfile()?.id;
  const { busy, problem, run } = useWork();
  const [wanted, setWanted] = useState(readWanted);
  /** Undefined until the iPhone says. */
  const [allowed, setAllowed] = useState<boolean>();
  const [isRefused, setRefused] = useState(false);

  useEffect(() => {
    const look = () =>
      void isAllowed().then(
        (now) => {
          setAllowed(now);
          if (now) setRefused(false);
        },
        (error: unknown) => console.error(error),
      );
    look();
    // They may come back from the iPhone's settings.
    const back = AppState.addEventListener("change", (state) => {
      if (state === "active") look();
    });
    return () => back.remove();
  }, []);

  const change = (kind: keyof Wanted, on: boolean) => {
    if (busy) return;
    const next = { ...wanted, [kind]: on };
    // At once, so that the switch doesn't jump back while the server answers.
    setWanted(next);
    run(async () => {
      let isSaved = false;
      try {
        isSaved = await saveWanted(next);
        setRefused(!isSaved);
        if (isSaved && on) setAllowed(true);
      } finally {
        if (!isSaved) setWanted(wanted);
      }
    });
  };
  // Not while the iPhone is still asking.
  const isOff = !busy && (isRefused || (allowed === false && Object.values(wanted).includes(true)));

  if (!me) {
    return (
      <SettingsPage title="Notifications" backTo="/settings">
        <ListsNeedAccount />
      </SettingsPage>
    );
  }
  return (
    <SettingsPage title="Notifications" backTo="/settings">
      {problem ? (
        <Text accessibilityRole="alert" weight={600}>
          {problem}
        </Text>
      ) : null}
      {isOff ? (
        <View style={[styles.off, { backgroundColor: colours.card }]}>
          <Text accessibilityRole="alert">
            Notifications are off for TasteDiary in your iPhone’s settings.
          </Text>
          <Button label="Open Settings" height={44} onPress={() => void Linking.openSettings()} />
        </View>
      ) : null}
      <SettingsGroup>
        {kinds.map(({ kind, label, about }) => (
          <View key={kind} style={styles.row}>
            <View style={{ flexShrink: 1 }}>
              <Text weight={500}>{label}</Text>
              <Text size={14} colour={colours.muted}>
                {about}
              </Text>
            </View>
            <Switch
              accessibilityLabel={label}
              accessibilityHint={about}
              value={wanted[kind]}
              disabled={busy}
              onValueChange={(on) => change(kind, on)}
              trackColor={{ true: colours.accent, false: colours.saucer }}
              ios_backgroundColor={colours.saucer}
              style={{ alignSelf: "center" }}
            />
          </View>
        ))}
      </SettingsGroup>
      <Text size={15} colour={colours.muted} style={{ lineHeight: 21 }}>
        Nothing else, and never adverts. They name the person and the list, not what was said.
      </Text>
    </SettingsPage>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 64,
    paddingVertical: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  off: { borderRadius: 22, padding: 16, gap: 12 },
});
