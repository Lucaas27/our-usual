import Constants from "expo-constants";
import { useState } from "react";
import { Platform, StyleSheet, Switch, View } from "react-native";
import { call } from "../account";
import { useTheme } from "../theme";
import { AboveKeyboard } from "./above-keyboard";
import { Button } from "./button";
import { Field } from "./field";
import { SettingsPage } from "./settings-page";
import { Text } from "./text";
import { useWork } from "./work";

/** Sends us a message, with or without an account. We answer by email. */
export function ContactForm({
  onClose,
  details,
  withDetails = false,
  onSent,
  about = "",
}: {
  onClose: () => void;
  /** What went wrong, from `describeError`. It goes only while its switch is on. */
  details?: string;
  /** Whether the switch starts on, for someone who has just said yes. */
  withDetails?: boolean;
  onSent?: () => void;
  /** What the message starts with, for them to add to or change. */
  about?: string;
}) {
  const { colours } = useTheme();
  const { busy, problem, run } = useWork();
  const [message, setMessage] = useState(about);
  const [email, setEmail] = useState("");
  const [isSent, setIsSent] = useState(false);
  const [isAdding, setIsAdding] = useState(withDetails);
  const added = details ? `\n\nDetails of the problem:\n${details}` : "";
  const isAdded = isAdding && added !== "";
  const address = email.trim();
  // Only catches slips. The server has the same rule.
  const isAddress = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/.test(address);

  if (isSent) {
    return (
      <SettingsPage title="Thank you" onBack={onClose}>
        <Text accessibilityRole="alert" colour={colours.muted} style={{ lineHeight: 24 }}>
          We have your message. We’ll reply to {address}.
        </Text>
        <Button label="Done" onPress={onClose} style={styles.button} />
      </SettingsPage>
    );
  }

  const send = () =>
    run(async () => {
      await call("POST", "/contact", {
        message: isAdded ? `${message.trim() || "(No message)"}${added}` : message,
        email: address,
        version: Constants.expoConfig?.version,
        system: String(Platform.Version),
      });
      onSent?.();
      setIsSent(true);
    });
  return (
    <AboveKeyboard>
      <SettingsPage
        title="Contact us"
        onBack={onClose}
        footer={
          <>
            {problem ? (
              <Text accessibilityRole="alert" weight={600}>
                {problem} Your message is still here.
              </Text>
            ) : null}
            <Button
              label={busy ? "Sending…" : "Send message"}
              disabled={busy || (message.trim() === "" && !isAdded) || !isAddress}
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
          // The server takes 4,000 in all.
          maxLength={4000 - added.length}
          editable={!busy}
          style={{ minHeight: 140, textAlignVertical: "top" }}
        />
        {details ? (
          <View style={{ gap: 10 }}>
            <View style={styles.switch}>
              <Text weight={600} size={17} style={{ flexShrink: 1 }}>
                Send details of the problem
              </Text>
              <Switch
                accessibilityLabel="Send details of the problem"
                value={isAdding}
                onValueChange={setIsAdding}
                disabled={busy}
                trackColor={{ true: colours.accent, false: colours.saucer }}
                ios_backgroundColor={colours.saucer}
              />
            </View>
            <Text size={15} colour={colours.muted} style={{ lineHeight: 21 }}>
              What kind of problem it was, and where in the app’s code. Nothing from your diary.
            </Text>
            {isAdding ? (
              <Text
                size={14}
                colour={colours.muted}
                style={[styles.details, { backgroundColor: colours.card }]}
              >
                {details}
              </Text>
            ) : null}
          </View>
        ) : null}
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
  switch: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  details: { borderRadius: 18, padding: 16, lineHeight: 20 },
  button: { marginTop: "auto", borderRadius: 18 },
});
