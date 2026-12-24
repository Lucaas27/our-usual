import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { useProfile } from "../account";
import { type Blocked, readBlocked, unblock } from "../safety";
import { useTheme } from "../theme";
import { Button } from "../ui/button";
import { ListsNeedAccount } from "../ui/lists-need-account";
import { Initial } from "../ui/people-sheet";
import { SettingsGroup, SettingsPage } from "../ui/settings-page";
import { Text } from "../ui/text";
import { useWork, wordsFor } from "../ui/work";

/** Everyone this person blocked, and a way to change their mind. */
export default function BlockedScreen() {
  const { colours } = useTheme();
  const me = useProfile()?.id;
  const [people, setPeople] = useState<Blocked>();
  const [notLoaded, setNotLoaded] = useState<string>();
  const { busy, problem, run } = useWork();
  const load = useCallback(async () => {
    try {
      setPeople(await readBlocked());
      setNotLoaded(undefined);
    } catch (error) {
      setNotLoaded(wordsFor(error));
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      if (me) void load();
    }, [me, load]),
  );
  const trouble = problem ?? notLoaded;

  return (
    <SettingsPage title="Blocked people" backTo="/settings">
      {!me ? <ListsNeedAccount /> : null}
      {me && trouble ? (
        <Text accessibilityRole="alert" weight={600}>
          {trouble}
        </Text>
      ) : null}
      {me && notLoaded ? (
        <Button
          label="Try again"
          tone="card"
          height={44}
          onPress={() => void load()}
          style={{ alignSelf: "flex-start" }}
        />
      ) : null}
      {me && !people && !notLoaded ? (
        <ActivityIndicator accessibilityLabel="Looking for blocked people" color={colours.muted} />
      ) : null}
      {me && people && people.length > 0 ? (
        <SettingsGroup>
          {people.map(({ id, name }) => (
            <View key={id} style={styles.person}>
              <Initial name={name} size={42} />
              <Text weight={500} numberOfLines={2} style={{ flex: 1 }}>
                {name}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Unblock ${name}`}
                accessibilityState={{ disabled: busy }}
                disabled={busy}
                onPress={() =>
                  run(async () => {
                    await unblock(id);
                    setPeople((now) => now?.filter((one) => one.id !== id));
                  })
                }
                style={[styles.unblock, { opacity: busy ? 0.5 : 1 }]}
              >
                <Text weight={600} colour={colours.accent}>
                  Unblock
                </Text>
              </Pressable>
            </View>
          ))}
        </SettingsGroup>
      ) : null}
      {me && people ? (
        <Text size={15} colour={colours.muted} style={{ lineHeight: 22 }}>
          {people.length > 0
            ? "They can’t see your profile, invite you to a list, or comment on your visits. They aren’t told. If you unblock someone, you’re not put back in each other’s lists."
            : "You haven’t blocked anyone. To block someone, open their profile and tap the dots."}
        </Text>
      ) : null}
    </SettingsPage>
  );
}

const styles = StyleSheet.create({
  person: { minHeight: 64, flexDirection: "row", alignItems: "center", gap: 14 },
  unblock: { minHeight: 44, justifyContent: "center" },
});
