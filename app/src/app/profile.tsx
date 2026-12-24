import { useRouter } from "expo-router";
import { ChevronLeft, ChevronRight, UserRound } from "lucide-react-native";
import type { ReactNode } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { connect, profilePhotoUri, signOut, useProfile } from "../account";
import { useCopyStatus } from "../backup";
import { countOf } from "../places";
import type { Provider } from "../sign-in";
import { type Look, onPicture, useTheme } from "../theme";
import { Button } from "../ui/button";
import { Face } from "../ui/face";
import { PhotoWall } from "../ui/photo-wall";
import { PictureButton, RimWithSeat, StatusBarOverPicture, usePastPicture } from "../ui/rim";
import { Text } from "../ui/text";
import { useWork } from "../ui/work";

export default function ProfileScreen() {
  const { colours, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const profile = useProfile();
  const { places, visits, photos } = useCopyStatus();
  const { busy, problem, run } = useWork();
  const height = insets.top + 170;
  const { isPast, onScroll } = usePastPicture(height);
  const totals = [countOf(places, "place"), countOf(visits, "visit"), countOf(photos, "photo")];

  const askToSignOut = () =>
    Alert.alert(
      "Sign out?",
      "Your diary stays on this phone.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Sign out", style: "destructive", onPress: () => run(signOut) },
      ],
      { userInterfaceStyle: isDark ? "dark" : "light" },
    );

  return (
    <View style={{ flex: 1, backgroundColor: colours.background }}>
      <StatusBarOverPicture isPast={isPast} />
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        onScroll={onScroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
      >
        <RimWithSeat
          height={height}
          shaded={photos > 0}
          picture={<PhotoWall />}
          seat={
            profile ? (
              <Face name={profile.name ?? ""} photo={profilePhotoUri()} size={84} />
            ) : (
              <UserRound size={40} color={colours.muted} />
            )
          }
        />
        <View style={styles.body}>
          <View style={{ alignItems: "center", gap: 2, paddingTop: 6 }}>
            <Text accessibilityRole="header" weight={600} size={27} style={styles.centred}>
              {profile ? (profile.name ?? "Your profile") : "You’re not signed in"}
            </Text>
            <Text size={15} colour={colours.muted} style={styles.centred}>
              {profile ? totals.join(", ") : "Your diary is only on this phone."}
            </Text>
            {profile ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push("/name")}
                style={styles.edit}
              >
                <Text weight={600} colour={colours.accent}>
                  Edit profile
                </Text>
              </Pressable>
            ) : (
              <Button
                label="Sign in or create an account"
                maxFontSizeMultiplier={1.3}
                onPress={() => router.push("/sign-in")}
                style={{ borderRadius: 18, alignSelf: "stretch", marginTop: 18, marginBottom: 18 }}
              />
            )}
          </View>
          {problem ? (
            <Text accessibilityRole="alert" weight={600} style={[styles.centred, styles.problem]}>
              {problem}
            </Text>
          ) : null}
          {profile
            ? (["apple", "google"] as const).map((provider) => (
                <SignInRow
                  key={provider}
                  provider={provider}
                  isConnected={profile.signIns.includes(provider)}
                  disabled={busy}
                  onConnect={() => run(() => connect(provider))}
                />
              ))
            : null}
          <LookRow />
          <Row label="Save or restore a copy" onPress={() => router.push("/data")}>
            <ChevronRight size={20} color={colours.muted} />
          </Row>
          {profile ? <Row label="Sign out" disabled={busy} onPress={askToSignOut} /> : null}
        </View>
      </ScrollView>
      <View style={{ position: "absolute", left: 16, top: insets.top + 4 }}>
        <PictureButton
          label="Back"
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
        >
          <ChevronLeft size={22} color={onPicture.ink} />
        </PictureButton>
      </View>
    </View>
  );
}

function SignInRow({
  provider,
  isConnected,
  disabled,
  onConnect,
}: {
  provider: Provider;
  isConnected: boolean;
  disabled: boolean;
  onConnect: () => void;
}) {
  const { colours } = useTheme();
  const name = provider === "apple" ? "Apple" : "Google";
  return (
    <View style={[styles.row, { borderColor: colours.saucer }]}>
      <Text colour={colours.muted}>{name}</Text>
      {isConnected ? (
        <Text weight={500}>Connected</Text>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Connect ${name}`}
          disabled={disabled}
          onPress={onConnect}
          style={[styles.connect, { opacity: disabled ? 0.5 : 1 }]}
        >
          <Text weight={600} colour={colours.accent}>
            Connect
          </Text>
        </Pressable>
      )}
    </View>
  );
}

const lookNames: [Look, string][] = [
  ["light", "Light"],
  ["dark", "Dark"],
  ["match-phone", "Phone"],
];

function LookRow() {
  const { colours, look, setLook } = useTheme();
  return (
    <View style={[styles.row, styles.wrap, { borderColor: colours.saucer }]}>
      <Text colour={colours.muted}>Look</Text>
      <View style={[styles.looks, { backgroundColor: colours.card }]}>
        {lookNames.map(([option, label]) => {
          const selected = look === option;
          return (
            <Pressable
              key={option}
              accessibilityRole="button"
              accessibilityLabel={option === "match-phone" ? "Match the phone" : label}
              accessibilityState={{ selected }}
              hitSlop={{ top: 4, bottom: 4 }}
              onPress={() => setLook(option)}
              style={[styles.look, selected && { backgroundColor: colours.ink }]}
            >
              <Text
                weight={600}
                size={15}
                colour={selected ? colours.background : colours.muted}
                maxFontSizeMultiplier={1.4}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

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
  const { colours } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[styles.row, { borderColor: colours.saucer, opacity: disabled ? 0.5 : 1 }]}
    >
      <Text weight={500} style={{ flexShrink: 1 }}>
        {label}
      </Text>
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 20 },
  centred: { textAlign: "center" },
  problem: { paddingBottom: 18 },
  edit: { minHeight: 44, justifyContent: "center", paddingHorizontal: 12, marginBottom: 6 },
  row: {
    minHeight: 56,
    paddingVertical: 6,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    borderTopWidth: 1,
  },
  wrap: { flexWrap: "wrap" },
  connect: { minHeight: 44, justifyContent: "center", paddingLeft: 16 },
  looks: { flexDirection: "row", padding: 3, borderRadius: 13 },
  look: { minHeight: 38, justifyContent: "center", paddingHorizontal: 13, borderRadius: 10 },
});
