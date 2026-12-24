import Constants from "expo-constants";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Platform, StyleSheet } from "react-native";
import { call } from "../account";
import { useTheme } from "../theme";
import { AboveKeyboard } from "../ui/above-keyboard";
import { Button } from "../ui/button";
import { Field } from "../ui/field";
import { SettingsPage } from "../ui/settings-page";
import { Text } from "../ui/text";
import { useWork } from "../ui/work";

/** Sends us a message, with or without an account. We answer by email. */
export default function ContactScreen() {
  const { colours } = useTheme();
  const router = useRouter();
  const { busy, problem, run } = useWork();
  const [message, setMessage] = useState("");
  const [email, setEmail] = useState("");
  const [isSent, setIsSent] = useState(false);
  const address = email.trim();
  // Only catches slips. The server has the same rule.
  const isAddress = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/.test(address);

  if (isSent) {
    return (
      <SettingsPage title="Thank you" backTo="/settings">
        <Text accessibilityRole="alert" colour={colours.muted} style={{ lineHeight: 24 }}>
          We have your message. We’ll reply to {address}.
        </Text>
        <Button
          label="Done"
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/settings"))}
          style={styles.button}
        />
      </SettingsPage>
    );
  }

  const send = () =>
    run(async () => {
      await call("POST", "/contact", {
        message,
        email: address,
        version: Constants.expoConfig?.version,
        system: String(Platform.Version),
      });
      setIsSent(true);
    });
  return (
    <AboveKeyboard>
      <SettingsPage
        title="Contact us"
        backTo="/settings"
        footer={
          <>
            {problem ? (
              <Text accessibilityRole="alert" weight={600}>
                {problem} Your message is still here.
              </Text>
            ) : null}
            <Button
              label={busy ? "Sending…" : "Send message"}
              disabled={busy || message.trim() === "" || !isAddress}
              onPress={send}
              style={{ borderRadius: 18 }}
            />
          </>
        }
      >
        <Text colour={colours.muted} style={{ lineHeight: 24 }}>
          A question, a problem or an idea. A person reads every message.
        </Text>
        <Field
          label="Message"
          value={message}
          onChangeText={setMessage}
          placeholder="What would you like to tell us?"
          multiline
          maxLength={4000}
          editable={!busy}
          style={{ minHeight: 140, textAlignVertical: "top" }}
        />
        <Field
          label="Your email"
          value={email}
          onChangeText={setEmail}
          placeholder="you@example.com"
          keyboardType="email-address"
          autoComplete="email"
          textContentType="emailAddress"
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={254}
          editable={!busy}
        />
        <Text size={15} colour={colours.muted} style={{ lineHeight: 21 }}>
          We use your email only to reply. We also get the app’s version and your iPhone’s, to help
          us fix problems.
        </Text>
      </SettingsPage>
    </AboveKeyboard>
  );
}

const styles = StyleSheet.create({
  button: { marginTop: "auto", borderRadius: 18 },
});
