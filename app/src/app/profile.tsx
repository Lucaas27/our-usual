import { useRouter } from "expo-router";
import { Check, ChevronLeft, ChevronRight, Moon, Sun, UserRound } from "lucide-react-native";
import { type ReactNode, useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { connect, profilePhotoUri, useProfile } from "../account";
import { useCopyStatus } from "../backup";
import { hasAccountHere, type Status, useStatus } from "../outbox";
import { countOf } from "../places";
import type { Provider } from "../sign-in";
import { deleteEverything, isAllSaved, signOutAndClear, sync } from "../sync";
import { onPicture, useTheme } from "../theme";
import { Button } from "../ui/button";
import { Face } from "../ui/face";
import { PhotoWall } from "../ui/photo-wall";
import { PictureButton, RimWithSeat, StatusBarOverPicture, usePastPicture } from "../ui/rim";
import { Sheet } from "../ui/sheet";
import { Text } from "../ui/text";
import { useWork } from "../ui/work";

export default function ProfileScreen() {
  const { colours, isDark, setLook } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const profile = useProfile();
  const { places, visits, photos } = useCopyStatus();
  const { busy, problem, run } = useWork();
  const status = useStatus();
  const [isDeleting, setDeleting] = useState(false);
  const height = insets.top + 170;
  const { isPast, onScroll } = usePastPicture(height);
  const totals = [countOf(places, "place"), countOf(visits, "visit"), countOf(photos, "photo")];

  const askToSignOut = () =>
    Alert.alert(
      isAllSaved(status) ? "Sign out?" : "Sign out and lose what isn’t saved?",
      isAllSaved(status)
        ? "Your diary leaves this phone. It stays in your account, and comes back when you sign in."
        : `Your account doesn’t have ${waiting(status)} yet, and signing out deletes them from this phone.`,
      [
        { text: "Cancel", style: "cancel" },
        { text: "Sign out", style: "destructive", onPress: () => run(signOutAndClear) },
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
          {profile ? <SavedRow status={status} /> : null}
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
          {profile || hasAccountHere() ? null : (
            <Row label="Save or restore a copy" onPress={() => router.push("/data")}>
              <ChevronRight size={20} color={colours.muted} />
            </Row>
          )}
          {profile ? (
            <>
              <Row label="Sign out" disabled={busy} onPress={askToSignOut} />
              <Row
                label="Delete account"
                isDanger
                disabled={busy}
                onPress={() => setDeleting(true)}
              />
            </>
          ) : null}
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
      <View style={{ position: "absolute", right: 16, top: insets.top + 4 }}>
        <PictureButton
          label={isDark ? "Switch to light" : "Switch to dark"}
          onPress={() => setLook(isDark ? "light" : "dark")}
        >
          {isDark ? (
            <Sun size={22} color={onPicture.ink} />
          ) : (
            <Moon size={22} color={onPicture.ink} />
          )}
        </PictureButton>
      </View>
      {isDeleting ? (
        <DeleteSheet
          what={`${countOf(visits, "visit")} and ${countOf(photos, "photo")}`}
          isWithApple={profile?.signIns.includes("apple") ?? false}
          onClose={() => setDeleting(false)}
        />
      ) : null}
    </View>
  );
}

function DeleteSheet({
  what,
  isWithApple,
  onClose,
}: {
  what: string;
  isWithApple: boolean;
  onClose: () => void;
}) {
  const { colours } = useTheme();
  const { busy, problem, run } = useWork();
  const remove = () =>
    run(async () => {
      if (await deleteEverything()) onClose();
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

function SavedRow({ status }: { status: Status }) {
  const { colours } = useTheme();
  const isSaved = isAllSaved(status);
  const isBehind = status.state === "behind";
  const coming = status.photosToFetch.size;
  const text = !isSaved
    ? `${waiting(status)} to save`
    : coming > 0
      ? `${countOf(coming, "photo")} on the way`
      : "Everything is saved";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Your diary, ${text}`}
      accessibilityHint="Checks your account now"
      onPress={() => void sync()}
      style={[styles.row, styles.wrap, { borderColor: colours.saucer }]}
    >
      <Text colour={colours.muted}>Your diary</Text>
      <View style={styles.saved}>
        {isSaved && coming === 0 ? (
          <Check size={18} color={colours.accent} strokeWidth={2.5} />
        ) : null}
        <Text weight={500}>{text}</Text>
      </View>
      {isBehind ? (
        <Text size={15} colour={colours.muted} style={{ width: "100%", paddingBottom: 6 }}>
          No connection. The app keeps trying, or tap to try now.
        </Text>
      ) : null}
    </Pressable>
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

function Row({
  label,
  isDanger = false,
  disabled,
  onPress,
  children,
}: {
  label: string;
  isDanger?: boolean;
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
      <Text weight={500} colour={isDanger ? colours.danger : colours.ink} style={{ flexShrink: 1 }}>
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
  wrap: { flexWrap: "wrap", alignContent: "center", rowGap: 0 },
  saved: { flexDirection: "row", alignItems: "center", gap: 7, flexShrink: 1 },
  keep: { minHeight: 48, alignItems: "center", justifyContent: "center" },
  connect: { minHeight: 44, justifyContent: "center", paddingLeft: 16 },
});
