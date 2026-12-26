import { useLocalSearchParams, useRouter } from "expo-router";
import { ChevronRight, HeartHandshake } from "lucide-react-native";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  acceptRules,
  AccountProblem,
  readAccount,
  refreshAccount,
  refuseRules,
  useProfile,
} from "../account";
import { openPage } from "../link";
import { noteRulesAsked, rulesAddress } from "../rules";
import { useTheme } from "../theme";
import { Button } from "../ui/button";
import { PhotoWall } from "../ui/photo-wall";
import { RimWithSeat, StatusBarOverPicture } from "../ui/rim";
import { Text } from "../ui/text";
import { Tick } from "../ui/tick";
import { useWork } from "../ui/work";

const inShort = [
  "Be kind. No threats, bullying or hate.",
  "Nothing illegal, sexual or violent. No spam or made-up visits.",
  "Share only your own words and photos, and nobody’s private details.",
  "We look at every report within 3 to 5 business days. We remove what breaks the terms, and can ban whoever posted it.",
];

/**
 * Asks someone to accept the rules and say that they are 13 or over. A new account can't go on
 * without it. Everyone else can say no, and is only kept from doing things in public.
 */
export default function RulesScreen() {
  const { suggested = "" } = useLocalSearchParams<{ suggested?: string }>();
  const { colours } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const now = useProfile()?.rules;
  // Stays the same while the screen closes, once there is nothing left to accept.
  const [first] = useState(now);
  const rules = now ?? first;
  const [isOldEnough, setOldEnough] = useState(false);
  const { busy, problem, run } = useWork();
  const close = () => (router.canGoBack() ? router.back() : router.replace("/"));
  const goOn = () =>
    readAccount()?.profile.name === null
      ? router.replace({ pathname: "/name", params: { suggested } })
      : close();

  const accept = (version: string) =>
    run(async () => {
      try {
        await acceptRules(version);
      } catch (error) {
        // The next try is then about the rules as they are now.
        if (error instanceof AccountProblem && error.reason === "rules_changed") {
          await refreshAccount();
        }
        throw error;
      }
      goOn();
    });
  const refuse = () =>
    run(async () => {
      if (rules?.isNew) {
        await refuseRules();
        close();
      } else {
        noteRulesAsked();
        goOn();
      }
    });

  return (
    <View style={{ flex: 1, backgroundColor: colours.background }}>
      <StatusBarOverPicture isPast={false} />
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: 16 }}
      >
        <RimWithSeat
          height={84}
          picture={<PhotoWall />}
          seat={
            <View style={[styles.seat, { backgroundColor: colours.accent }]}>
              <HeartHandshake size={38} color={colours.onAccent} strokeWidth={2.2} />
            </View>
          }
        />
        <View style={styles.words}>
          <Text accessibilityRole="header" weight={600} size={28} style={{ lineHeight: 34 }}>
            Terms and Conditions
          </Text>
          {inShort.map((rule) => (
            <View key={rule} style={styles.rule}>
              <View style={[styles.dot, { backgroundColor: colours.accent }]} />
              <Text style={{ flex: 1, lineHeight: 24 }}>{rule}</Text>
            </View>
          ))}
          <Pressable
            accessibilityRole="link"
            onPress={() => void openPage(rulesAddress)}
            style={styles.link}
          >
            <Text weight={600} colour={colours.accent}>
              Read the full terms
            </Text>
            <ChevronRight size={18} color={colours.accent} />
          </Pressable>
        </View>
        {rules ? (
          <Text size={15} colour={colours.muted} style={styles.ifNot}>
            {rules.isNew
              ? "You need to accept these to have an account. Without one, you can still keep a diary on this phone."
              : "Your diary and private lists stay the same if you say no. You just can’t make a list public, add to a public list, show your visits in one, or comment or react there."}
          </Text>
        ) : null}
      </ScrollView>
      {/* Always in sight, so that saying no is as easy to find as saying yes. */}
      <View
        style={[
          styles.answers,
          { borderTopColor: colours.saucer, paddingBottom: Math.max(insets.bottom, 16) },
        ]}
      >
        {rules ? (
          <>
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: isOldEnough, disabled: busy }}
              disabled={busy}
              onPress={() => setOldEnough(!isOldEnough)}
              style={styles.age}
            >
              <Text weight={600} size={17} style={{ flex: 1 }}>
                I’m 13 or over
              </Text>
              <Tick checked={isOldEnough} />
            </Pressable>
            {problem ? (
              <Text accessibilityRole="alert" weight={600}>
                {problem}
              </Text>
            ) : null}
            <Button
              label="Accept"
              disabled={busy || !isOldEnough}
              onPress={() => accept(rules.version)}
              style={styles.button}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: busy }}
              disabled={busy}
              onPress={refuse}
              style={styles.no}
            >
              <Text weight={600} size={17}>
                {rules.isNew ? "Decline" : "Not now"}
              </Text>
            </Pressable>
          </>
        ) : (
          <Button label="Close" onPress={close} style={styles.button} />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  seat: { width: 84, height: 84, borderRadius: 42, alignItems: "center", justifyContent: "center" },
  words: { gap: 10, paddingHorizontal: 20, paddingTop: 8 },
  rule: { flexDirection: "row", gap: 12 },
  dot: { width: 7, height: 7, borderRadius: 4, marginTop: 9 },
  link: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    alignSelf: "flex-start",
  },
  ifNot: { lineHeight: 22, paddingHorizontal: 20, paddingTop: 10 },
  answers: { gap: 4, paddingHorizontal: 20, paddingTop: 4, borderTopWidth: 1 },
  age: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: 14 },
  button: { borderRadius: 18 },
  no: { minHeight: 48, alignItems: "center", justifyContent: "center" },
});
