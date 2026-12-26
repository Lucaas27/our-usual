import { randomUUID } from "expo-crypto";
import { useState } from "react";
import { Pressable, StyleSheet, Switch, View } from "react-native";
import { openApp, openPage } from "../link";
import { rulesAddress } from "../rules";
import { block, longestDetails, type Reason, reasons, report, type Reported } from "../safety";
import { useTheme } from "../theme";
import { Button } from "./button";
import { Field } from "./field";
import { Sheet } from "./sheet";
import { Text } from "./text";
import { useWork } from "./work";

/** Says what is wrong with something, and can block whoever it is from. */
export function ReportSheet({
  title,
  name,
  what,
  onClose,
  onSent,
}: {
  title: string;
  /** Whose it is. */
  name: string;
  what: Reported;
  onClose: () => void;
  /** Once they have read that it was sent. What was reported is hidden from them by then. */
  onSent: (isBlocked: boolean) => void;
}) {
  const { colours } = useTheme();
  const { busy, problem, run } = useWork();
  const [reportId] = useState(randomUUID);
  const [reason, setReason] = useState<Reason>();
  const [details, setDetails] = useState("");
  const [blocksToo, setBlocksToo] = useState(false);
  const [isSent, setIsSent] = useState(false);

  if (isSent) {
    const finish = () => onSent(blocksToo);
    return (
      <Sheet
        title="Thank you"
        onClose={finish}
        footer={<Button label="Done" onPress={finish} style={styles.button} />}
      >
        <Text accessibilityRole="alert" style={styles.words}>
          We’ll look at it within 3 to 5 business days
          {reason === "child_in_danger" ? ", and we look at reports like this first" : ""}. We may
          remove it, and stop the person from sharing. We won’t tell them who reported it.
          {blocksToo ? ` You and ${name} won’t see each other again.` : ""}
        </Text>
        <Text weight={600} style={styles.words}>
          If someone is in danger, call <Call number="999" />.
        </Text>
        <Text style={styles.words}>
          <Text weight={600}>Need to talk?</Text> If you’re under 19, Childline is free on{" "}
          <Call number="0800 1111" />. For worries about eating, see{" "}
          <Link
            text="beateatingdisorders.org.uk"
            onPress={() => void openPage("https://www.beateatingdisorders.org.uk")}
          />
          . If you’re thinking of hurting yourself, call Samaritans on <Call number="116 123" />, at
          any time.
        </Text>
      </Sheet>
    );
  }

  const send = () =>
    run(async () => {
      if (!reason) return;
      await report(reportId, what, reason, details);
      if (blocksToo) await block(what.personId);
      setIsSent(true);
    });
  return (
    <Sheet
      title={title}
      onClose={busy ? () => undefined : onClose}
      footer={
        <Button
          label={busy ? "Sending…" : "Send report"}
          disabled={busy || !reason}
          onPress={send}
          style={styles.button}
        />
      }
    >
      <View accessibilityRole="radiogroup">
        {(Object.keys(reasons) as Reason[]).map((one) => {
          const checked = one === reason;
          return (
            <Pressable
              key={one}
              accessibilityRole="radio"
              accessibilityState={{ checked }}
              onPress={() => setReason(one)}
              style={styles.reason}
            >
              <View
                style={[
                  styles.circle,
                  checked
                    ? { borderWidth: 7, borderColor: colours.accent }
                    : { borderWidth: 2, borderColor: colours.muted },
                ]}
              />
              <Text style={{ flexShrink: 1 }}>{reasons[one]}</Text>
            </Pressable>
          );
        })}
      </View>
      <Field
        label="Something else to tell us?"
        value={details}
        onChangeText={setDetails}
        placeholder="Optional"
        multiline
        maxLength={longestDetails}
        editable={!busy}
        style={{ minHeight: 96, textAlignVertical: "top" }}
      />
      <View style={[styles.block, { backgroundColor: colours.card }]}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text weight={500}>Block {name} too</Text>
          <Text size={15} colour={colours.muted}>
            You won’t see each other again
          </Text>
        </View>
        <Switch
          accessibilityLabel={`Block ${name} too`}
          value={blocksToo}
          onValueChange={setBlocksToo}
          disabled={busy}
          trackColor={{ true: colours.accent, false: colours.saucer }}
          ios_backgroundColor={colours.saucer}
          style={{ alignSelf: "center" }}
        />
      </View>
      <Text size={15} colour={colours.muted} style={{ lineHeight: 21 }}>
        We look at every report within 3 to 5 business days. {name} isn’t told who sent it.
      </Text>
      <Pressable
        accessibilityRole="link"
        onPress={() => void openPage(rulesAddress)}
        style={styles.rules}
      >
        <Text size={15} weight={600} colour={colours.accent}>
          Read the Terms and Conditions
        </Text>
      </Pressable>
      {problem ? (
        <Text accessibilityRole="alert" weight={600}>
          {problem}
        </Text>
      ) : null}
    </Sheet>
  );
}

/** Words inside a text that do something. */
function Link({ text, label, onPress }: { text: string; label?: string; onPress: () => void }) {
  const { colours } = useTheme();
  return (
    <Text
      accessibilityRole="link"
      accessibilityLabel={label}
      weight={600}
      colour={colours.accent}
      onPress={onPress}
    >
      {text}
    </Text>
  );
}

const Call = ({ number }: { number: string }) => (
  <Link
    // Never split over two lines.
    text={number.replaceAll(" ", "\u00A0")}
    label={`Call ${number}`}
    onPress={() => void openApp(`tel:${number.replaceAll(" ", "")}`, "The phone")}
  />
);

const styles = StyleSheet.create({
  button: { borderRadius: 18 },
  words: { lineHeight: 24 },
  reason: { minHeight: 50, flexDirection: "row", alignItems: "center", gap: 14 },
  circle: { width: 24, height: 24, borderRadius: 12 },
  rules: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
  block: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 18,
  },
});
