import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { profilePhotoUri, refreshAccount, saveName, useProfile } from "../account";
import { useTheme } from "../theme";
import { AboveKeyboard } from "../ui/above-keyboard";
import { Button } from "../ui/button";
import { Face } from "../ui/face";
import { Field } from "../ui/field";
import { FlaggedPhoto } from "../ui/flagged-photo";
import { PhotoWall } from "../ui/photo-wall";
import { waitFrom } from "../ui/photos-wait";
import { useProfilePhoto } from "../ui/profile-photo";
import { RimWithSeat, StatusBarOverPicture } from "../ui/rim";
import { Text } from "../ui/text";
import { useWork } from "../ui/work";

/** What to call someone, and their photo. New accounts come here first, and it's changed here later. */
export default function NameScreen() {
  const { suggested = "" } = useLocalSearchParams<{ suggested?: string }>();
  const { colours } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const profile = useProfile();
  // Only while it opens: saving gives a new account its name just before the screen closes.
  const [isNew] = useState(!profile?.name);
  const [name, setName] = useState(profile?.name ?? suggested);
  const { busy, problem, run } = useWork();
  const askForPhoto = useProfilePhoto(run);
  const photo = profilePhotoUri();
  const wait = photo ? waitFrom(profile?.photoWaits) : undefined;
  // A photo is checked after it was saved, so what is known here may be from before.
  useFocusEffect(
    useCallback(() => {
      if (profilePhotoUri()) void refreshAccount();
    }, []),
  );
  const close = () => (router.canGoBack() ? router.back() : router.replace("/"));

  return (
    <AboveKeyboard>
      <StatusBarOverPicture isPast={false} />
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ flexGrow: 1, paddingBottom: Math.max(insets.bottom, 20) }}
      >
        <RimWithSeat
          height={isNew ? 230 : 150}
          picture={<PhotoWall />}
          seat={<Face name={name} photo={photo} size={84} isMe />}
        />
        <View style={styles.form}>
          <View style={{ gap: 10 }}>
            <Text accessibilityRole="header" weight={600} size={28} style={{ lineHeight: 34 }}>
              {isNew ? "What should we call you?" : "Your profile"}
            </Text>
            <Text colour={colours.muted} style={{ lineHeight: 24 }}>
              People you share a list with see your name and photo. Everyone does if you show your
              visits in a public list, or say something in one. Anyone you send an invitation to
              sees your name.
            </Text>
          </View>
          <Field
            label="Name"
            value={name}
            onChangeText={setName}
            maxLength={50}
            autoComplete="given-name"
            textContentType="givenName"
            autoCorrect={false}
            returnKeyType="done"
          />
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={() => askForPhoto(photo !== undefined)}
            style={styles.photo}
          >
            <Text weight={600} colour={colours.accent}>
              {photo ? "Change photo" : "Add a photo of you"}
            </Text>
          </Pressable>
          {photo && profile?.photoFlagged ? <FlaggedPhoto flagged={profile.photoFlagged} /> : null}
          {wait ? (
            <Text size={15} colour={colours.muted}>
              {wait.why === "new"
                ? `Your account is new, so your photo shows in public lists from ${wait.day}.`
                : "Your profile was reported, so your photo stays out of public lists until we’ve looked at it."}
            </Text>
          ) : null}
          {problem ? (
            <Text accessibilityRole="alert" weight={600}>
              {problem}
            </Text>
          ) : null}
          <View style={{ flex: 1, justifyContent: "flex-end", gap: 4 }}>
            <Button
              label={busy ? "Saving…" : isNew ? "Create my account" : "Save"}
              disabled={busy || name.trim() === ""}
              onPress={() =>
                run(async () => {
                  await saveName(name);
                  close();
                })
              }
              style={{ borderRadius: 18 }}
            />
            {isNew ? null : (
              <Pressable accessibilityRole="button" onPress={close} style={styles.link}>
                <Text weight={600} size={17}>
                  Cancel
                </Text>
              </Pressable>
            )}
          </View>
        </View>
      </ScrollView>
    </AboveKeyboard>
  );
}

const styles = StyleSheet.create({
  form: { flexGrow: 1, gap: 18, paddingHorizontal: 20, paddingTop: 8 },
  photo: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
  link: { minHeight: 48, alignItems: "center", justifyContent: "center" },
});
