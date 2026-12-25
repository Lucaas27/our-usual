import { type ErrorBoundaryProps, useRouter, useSegments } from "expo-router";
import { type ReactNode, useEffect, useState } from "react";
import { ScrollView, StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { startProblem } from "../db";
import { describeError, noteError } from "../last-error";
import { useTheme } from "../theme";
import { Button } from "./button";
import { ContactForm } from "./contact-form";
import { Text } from "./text";

const wentWrong = "Something went wrong";
const isSafe = "Your diary is safe. Try again, or close TasteDiary and open it again.";

/** In place of one screen that couldn't be drawn. */
export function BrokenScreen({ error, retry }: ErrorBoundaryProps) {
  useEffect(() => noteError(error), [error]);
  const router = useRouter();
  const [first] = useSegments();
  return (
    <Page title={wentWrong} words={isSafe}>
      <Again onPress={() => void retry()} />
      {/* The four main pages have the menu under them. */}
      {first === "(tabs)" ? null : (
        <Button
          label="Open my diary"
          tone="card"
          onPress={() => router.dismissTo("/")}
          style={styles.button}
        />
      )}
    </Page>
  );
}

/** In place of the whole app. */
export function BrokenApp({ error, retry }: ErrorBoundaryProps) {
  useEffect(() => noteError(error), [error]);
  return (
    <Page title={wentWrong} words={isSafe}>
      <Again onPress={() => void retry()} />
    </Page>
  );
}

/** In place of the whole app, when the diary on this phone can't be opened. */
export function CannotStart({ retry }: { retry: () => void }) {
  const [isWriting, setIsWriting] = useState(false);
  if (isWriting) {
    return (
      <ContactForm details={describeError(startProblem())} onClose={() => setIsWriting(false)} />
    );
  }
  return (
    <Page
      title="Your diary didn’t open"
      words="Nothing has been deleted. Check that your iPhone has some free space, then try again. Please don’t delete the app, because your newest visits may only be on this phone."
    >
      <Again onPress={retry} />
      <Button
        label="Send us a message"
        tone="card"
        onPress={() => setIsWriting(true)}
        style={styles.button}
      />
    </Page>
  );
}

const Again = ({ onPress }: { onPress: () => void }) => (
  <Button label="Try again" onPress={onPress} style={styles.button} />
);

function Page({ title, words, children }: { title: string; words: string; children: ReactNode }) {
  const { colours } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colours.background }}
      contentContainerStyle={[
        styles.page,
        { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 },
      ]}
    >
      <Text accessibilityRole="header" weight={600} size={28} style={{ lineHeight: 34 }}>
        {title}
      </Text>
      <Text
        accessibilityRole="alert"
        colour={colours.muted}
        style={{ lineHeight: 24, marginBottom: 14 }}
      >
        {words}
      </Text>
      {children}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, justifyContent: "center", gap: 10, paddingHorizontal: 20 },
  button: { borderRadius: 18 },
});
