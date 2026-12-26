import { useLocalSearchParams, useRouter } from "expo-router";
import { type ReactNode, useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AccountProblem, useProfile } from "../account";
import { joinByLink, lookAtLink, readLists, refreshLists } from "../lists";
import { saveSetting } from "../settings";
import { useTheme } from "../theme";
import { Button } from "../ui/button";
import { Face } from "../ui/face";
import { RimWithSeat, Saucers, StatusBarOverPicture } from "../ui/rim";
import { Text } from "../ui/text";
import { useWork, wordsFor } from "../ui/work";

/**
 * Where an invitation link leads. iOS opens it here by itself, with the code still after the #, or the
 * web page in `server/src/join-page.ts` does, with `?code=`. This screen holds the code, and stays
 * underneath while someone signs in and says what to call them.
 */
export default function JoinScreen() {
  const { code, "#": afterHash } = useLocalSearchParams<{
    code?: string | string[];
    "#"?: string;
  }>();
  const one = typeof code === "string" ? code : (afterHash ?? "");
  // Another link starts afresh.
  return <Invitation key={one} code={one} />;
}

type Step =
  | { name: "looking" }
  | { name: "asked"; list: string; from: string; isPublic: boolean }
  | { name: "already in"; list: string; id: string }
  | { name: "gone" }
  | { name: "unknown"; problem: string };

const isGone = (error: unknown) =>
  error instanceof AccountProblem && error.reason === "no_invitation";

function Invitation({ code }: { code: string }) {
  const { colours } = useTheme();
  const router = useRouter();
  const isSignedIn = useProfile() !== undefined;
  const { busy, problem, run } = useWork();
  const [step, setStep] = useState<Step>(() => {
    // Before the first screen underneath offers to sign in, which would cover the invitation.
    saveSetting("sign-in-offered", "yes");
    return { name: code ? "looking" : "gone" };
  });
  const isLooking = step.name === "looking";
  const close = () => (router.canGoBack() ? router.back() : router.replace("/"));

  useEffect(() => {
    if (!isLooking) return;
    lookAtLink(code).then(
      ({ name, from, isPublic }) => setStep({ name: "asked", list: name, from, isPublic }),
      (error: unknown) =>
        setStep(isGone(error) ? { name: "gone" } : { name: "unknown", problem: wordsFor(error) }),
    );
  }, [isLooking, code]);

  const join = (list: string, isPublic: boolean) =>
    run(async () => {
      try {
        // Joining twice gives the same answer as joining once, so look first.
        await refreshLists();
        const before = readLists().lists;
        const id = await joinByLink(code, isPublic);
        if (before.some((one) => one.id === id)) setStep({ name: "already in", list, id });
        else router.replace({ pathname: "/list/[id]", params: { id } });
      } catch (error) {
        if (!isGone(error)) throw error;
        setStep({ name: "gone" });
      }
    });

  switch (step.name) {
    case "looking":
      return <Page title="Opening your invitation…" />;
    case "asked":
      return (
        <Page
          title={`${step.from} invited you to “${step.list}”`}
          text={`Add places, review each other’s and leave comments. The people in the list will see your name and photo, and only the visits you put in it.${
            step.isPublic
              ? " This list is public, so everyone else in TasteDiary sees them too."
              : ""
          }`}
          problem={problem}
          seat={<Face name={step.from} size={84} />}
          no={{ label: "Not now", onPress: close }}
        >
          {isSignedIn ? (
            <Button
              label={busy ? "Joining…" : "Join the list"}
              disabled={busy}
              onPress={() => join(step.list, step.isPublic)}
              style={styles.button}
            />
          ) : (
            <>
              <Text colour={colours.muted} style={styles.words}>
                You need an account to join. You come back here after signing in.
              </Text>
              <Button
                label="Sign in to join"
                onPress={() => router.push({ pathname: "/sign-in", params: { then: "back" } })}
                style={styles.button}
              />
            </>
          )}
        </Page>
      );
    case "already in":
      return (
        <Page
          title={`You’re already in “${step.list}”`}
          text="This link hasn’t been used, so it still works for someone else."
          no={{ label: "Not now", onPress: close }}
        >
          <Button
            label="Open the list"
            onPress={() => router.replace({ pathname: "/list/[id]", params: { id: step.id } })}
            style={styles.button}
          />
        </Page>
      );
    case "gone":
      return (
        <Page
          title="This invitation doesn’t work any more"
          text="Each link works for one person, once, within 14 days. If you’ve already joined, you’ll find it in your lists. If not, ask for a new link."
          no={{ label: "Close", onPress: close }}
        >
          <Button
            label="Your lists"
            onPress={() => router.dismissTo("/lists")}
            style={styles.button}
          />
        </Page>
      );
    case "unknown":
      return (
        <Page
          title="Your invitation didn’t open"
          text={step.problem}
          no={{ label: "Not now", onPress: close }}
        >
          <Button
            label="Try again"
            onPress={() => setStep({ name: "looking" })}
            style={styles.button}
          />
        </Page>
      );
  }
}

function Page({
  title,
  text,
  problem,
  seat,
  no,
  children,
}: {
  title: string;
  text?: string;
  problem?: string;
  seat?: ReactNode;
  no?: { label: string; onPress: () => void };
  children?: ReactNode;
}) {
  const { colours } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: colours.background }}>
      <StatusBarOverPicture isPast={false} />
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={{ flexGrow: 1, paddingBottom: Math.max(insets.bottom, 16) }}
      >
        <RimWithSeat height={insets.top + 230} picture={<Saucers />} seat={seat} />
        <View accessibilityLiveRegion="polite" style={{ gap: 10, paddingHorizontal: 20 }}>
          <Text accessibilityRole="header" weight={600} size={30} style={{ lineHeight: 35 }}>
            {title}
          </Text>
          {text ? (
            <Text colour={colours.muted} style={styles.words}>
              {text}
            </Text>
          ) : null}
        </View>
        <View style={styles.answers}>
          {problem ? (
            <Text accessibilityRole="alert" weight={600}>
              {problem}
            </Text>
          ) : null}
          {children}
          {no ? (
            <Pressable accessibilityRole="button" onPress={no.onPress} style={styles.no}>
              <Text weight={600} size={17}>
                {no.label}
              </Text>
            </Pressable>
          ) : null}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  words: { lineHeight: 24 },
  answers: { flex: 1, justifyContent: "flex-end", gap: 10, paddingHorizontal: 20, paddingTop: 32 },
  button: { borderRadius: 18 },
  no: { minHeight: 52, alignItems: "center", justifyContent: "center" },
});
