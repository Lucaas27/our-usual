import { useFocusEffect } from "expo-router";
import { Smartphone, Tablet } from "lucide-react-native";
import { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { type Device, readDevices, signOutDevice, signOutOthers, useProfile } from "../account";
import { useTheme } from "../theme";
import { Button } from "../ui/button";
import { useConfirm } from "../ui/confirm";
import { ListsNeedAccount } from "../ui/lists-need-account";
import { SettingsGroup, SettingsPage } from "../ui/settings-page";
import { Text } from "../ui/text";
import { useWork, wordsFor } from "../ui/work";

const nameOf = ({ model }: Device) => model ?? "Unknown device";

/** Everywhere this person is signed in, and a way to sign out any of the others. */
export default function DevicesScreen() {
  const { colours } = useTheme();
  const me = useProfile()?.id;
  const [devices, setDevices] = useState<Device[]>();
  const [notLoaded, setNotLoaded] = useState<string>();
  const { busy, problem, run } = useWork();
  const confirm = useConfirm();
  const load = useCallback(async () => {
    try {
      setDevices(await readDevices());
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
  const others = devices?.filter(({ isThis }) => !isThis) ?? [];

  const askToSignOut = (device: Device) =>
    confirm(
      `Sign out ${nameOf(device)}?`,
      "Nothing new will reach it, but the diary already on it stays.",
      "Sign out",
      () =>
        run(async () => {
          await signOutDevice(device.id);
          await load();
        }),
    );
  const askToSignOutOthers = () =>
    confirm(
      "Sign out all other devices?",
      "Nothing new will reach them, but the diary already on them stays.",
      "Sign out",
      () =>
        run(async () => {
          await signOutOthers();
          await load();
        }),
    );

  return (
    <SettingsPage title="Devices" backTo="/settings">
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
      {me && !devices && !notLoaded ? (
        <ActivityIndicator accessibilityLabel="Looking for your devices" color={colours.muted} />
      ) : null}
      {me && devices ? (
        <>
          <SettingsGroup>
            {devices.map((device) => {
              const Icon = device.model?.startsWith("iPad") ? Tablet : Smartphone;
              return (
                <View key={device.id} style={styles.device}>
                  <Icon size={24} color={colours.muted} />
                  <View accessible style={{ flex: 1, gap: 2 }}>
                    <Text weight={500}>{nameOf(device)}</Text>
                    <Text size={15} colour={colours.muted}>
                      {device.isThis ? "This device" : `Last used ${dayOf(device.lastUsedAt)}`}
                    </Text>
                  </View>
                  {device.isThis ? null : (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Sign out ${nameOf(device)}`}
                      accessibilityState={{ disabled: busy }}
                      disabled={busy}
                      onPress={() => askToSignOut(device)}
                      style={[styles.signOut, { opacity: busy ? 0.5 : 1 }]}
                    >
                      <Text weight={600} colour={colours.danger}>
                        Sign out
                      </Text>
                    </Pressable>
                  )}
                </View>
              );
            })}
          </SettingsGroup>
          {others.length > 1 ? (
            <Button
              label="Sign out all other devices"
              tone="card"
              disabled={busy}
              onPress={askToSignOutOthers}
              style={{ borderRadius: 18 }}
            />
          ) : null}
          {others.length > 0 ? (
            <Text size={15} colour={colours.muted} style={{ lineHeight: 22 }}>
              If you lost a device, erase it with Apple’s Find My too.
            </Text>
          ) : null}
        </>
      ) : null}
    </SettingsPage>
  );
}

/** "today", "yesterday" or "24 December". */
function dayOf(seconds: number) {
  const day = new Date(seconds * 1000);
  const now = new Date();
  const isSame = (other: Date) => day.toDateString() === other.toDateString();
  if (isSame(now)) return "today";
  if (isSame(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))) return "yesterday";
  return day.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    ...(day.getFullYear() !== now.getFullYear() && { year: "numeric" }),
  });
}

const styles = StyleSheet.create({
  device: {
    minHeight: 68,
    paddingVertical: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  signOut: { minHeight: 44, justifyContent: "center" },
});
