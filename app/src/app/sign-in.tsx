import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { readAccount, signIn } from "../account";
import { photosOf, usePlaces } from "../places";
import { asksForRules } from "../rules";
import type { Provider } from "../sign-in";
import { hasDiaryOfAnother } from "../sync";
import { useTheme } from "../theme";
import { Photo } from "../ui/photo";
import { RimWithSeat, Saucers, StatusBarOverPicture } from "../ui/rim";
import { ScoreCup } from "../ui/score-cup";
import { SignInButtons } from "../ui/sign-in-buttons";
import { Text } from "../ui/text";
import { useWork } from "../ui/work";

/** Someone may be signing in on a phone that holds another person's diary. */
const askToAdd = (isDark: boolean) =>
  new Promise<boolean>((answer) =>
    Alert.alert(
      "Add this phone’s diary?",
      "The diary on this phone is from another account. If you sign in, its visits and photos are added to yours.",
      [
        { text: "Cancel", style: "cancel", onPress: () => answer(false) },
        { text: "Add and sign in", onPress: () => answer(true) },
      ],
      { userInterfaceStyle: isDark ? "dark" : "light" },
    ),
  );

/**
 * One page for both: the first time makes an account, and after that it opens the same one. With
 * `then` as "back", it returns to the screen that asked, which is waiting to carry on.
 */
export default function SignInScreen() {
  const { then } = useLocalSearchParams<{ then?: "back" }>();
  const { colours, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [provider, setProvider] = useState<Provider>();
  const { busy, problem, run } = useWork();
  const [best] = usePlaces();
  const photo = best && photosOf(best)[0];
  const close = () => (router.canGoBack() ? router.back() : router.replace("/"));

  const start = (chosen: Provider) => {
    setProvider(chosen);
    run(async () => {
      const result = await signIn(
        chosen,
        async (personId) => !hasDiaryOfAnother(personId) || askToAdd(isDark),
      );
      if (!result) return;
      if (result.isNew) {
        router.replace({
          // The rules lead on to the name.
          pathname: readAccount()?.profile.rules ? "/rules" : "/name",
          params: { suggested: result.name ?? "" },
        });
      } else {
        // Closed first, so that going back from the next page doesn’t offer to sign in again.
        close();
        if (then !== "back") router.push("/welcome");
        if (asksForRules()) router.push("/rules");
      }
    });
  };

  return (
    <View style={{ flex: 1, backgroundColor: colours.background }}>
      <StatusBarOverPicture isPast={false} />
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={{ flexGrow: 1, paddingBottom: Math.max(insets.bottom, 16) }}
      >
        <RimWithSeat
          height={260}
          picture={photo ? <Photo name={photo} style={{ flex: 1 }} /> : <Saucers />}
          seat={best ? <ScoreCup score={best.score} size={84} /> : undefined}
        />
        <View style={styles.words}>
          <Text accessibilityRole="header" weight={600} size={30} style={{ lineHeight: 35 }}>
            Keep your diary safe
          </Text>
          <Text colour={colours.muted} style={{ lineHeight: 24 }}>
            Sign in or create an account. Your visits and photos save to it, and come back on any
            phone.
          </Text>
        </View>
        <View style={styles.buttons}>
          {problem ? (
            <Text accessibilityRole="alert" weight={600} style={{ textAlign: "center" }}>
              {problem}
            </Text>
          ) : null}
          <SignInButtons busy={busy ? provider : undefined} onPress={start} />
          <Pressable accessibilityRole="button" onPress={close} style={styles.later}>
            <Text weight={600} size={17}>
              Not now
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  words: { gap: 10, paddingHorizontal: 20, paddingTop: 8 },
  buttons: { flex: 1, justifyContent: "flex-end", gap: 10, paddingHorizontal: 20, paddingTop: 32 },
  later: { minHeight: 52, alignItems: "center", justifyContent: "center" },
});
