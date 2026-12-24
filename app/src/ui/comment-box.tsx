import { ArrowUp } from "lucide-react-native";
import { type ComponentRef, type Ref, useRef, useState } from "react";
import { TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { entryKey, type Group } from "../list-places";
import { comment, newCommentId, type SharedEntry } from "../lists";
import { dateName } from "../places";
import { useTheme } from "../theme";
import { RoundButton } from "./button";
import { Text } from "./text";
import { useWork } from "./work";

/** Where you say something about one visit, or about someone's wish to go. */
export function CommentBox({
  ref,
  group,
  target,
  name,
  isMine,
  showsWhich,
  onStart,
  onSent,
}: {
  ref: Ref<ComponentRef<typeof TextInput>>;
  group: Group;
  /** Missing if it left the list while this person was writing. */
  target?: SharedEntry;
  name?: string;
  isMine: boolean;
  showsWhich: boolean;
  /** From now on the words belong to this visit, even if a newer one arrives. */
  onStart: () => void;
  onSent: () => void;
}) {
  const [text, setText] = useState("");
  const { colours, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const { busy, problem, run } = useWork();
  // The same words about the same visit keep their ID, so that a second try never says it twice.
  const tried = useRef<{ about: string; id: string }>(undefined);

  const words = text.trim();
  const canSend = words !== "" && !busy && target !== undefined;
  const send = () => {
    if (!canSend) return;
    const { personId, id } = target;
    const about = `${entryKey(target)} ${words}`;
    if (tried.current?.about !== about) tried.current = { about, id: newCommentId() };
    const commentId = tried.current.id;
    run(async () => {
      await comment({ listId: group.listId, personId, id }, commentId, words, group);
      await group.reload?.();
      tried.current = undefined;
      setText("");
      onSent();
    });
  };

  const whose = isMine ? "your" : `${name}’s`;
  const which = !target
    ? "This isn’t in the list any more. Choose Comment on another to send your words there."
    : target.visit
      ? `About ${whose} visit, ${dateName(target.visit.visitedOn, "short")}`
      : `About ${whose} wish to go`;
  const label = isMine ? "Say something about your own" : `Say something to ${name ?? "them"}`;
  return (
    <View
      style={{
        gap: 8,
        paddingTop: 10,
        paddingHorizontal: 20,
        paddingBottom: Math.max(insets.bottom, 14),
        backgroundColor: colours.background,
      }}
    >
      {problem ? (
        <Text accessibilityRole="alert" size={15}>
          {problem} Your words are still here.
        </Text>
      ) : null}
      {showsWhich || !target ? (
        <Text size={14} colour={colours.muted}>
          {which}
        </Text>
      ) : null}
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8 }}>
        <TextInput
          ref={ref}
          accessibilityLabel={label}
          accessibilityHint={which}
          placeholder={`${label}…`}
          placeholderTextColor={colours.muted}
          selectionColor={colours.accent}
          keyboardAppearance={isDark ? "dark" : "light"}
          maxFontSizeMultiplier={1.6}
          multiline
          // The server takes no more than this.
          maxLength={500}
          editable={!busy}
          value={text}
          onChangeText={(next) => {
            setText(next);
            if (next) onStart();
          }}
          style={{
            flex: 1,
            minHeight: 52,
            maxHeight: 140,
            paddingHorizontal: 18,
            paddingTop: 15,
            paddingBottom: 15,
            borderRadius: 24,
            backgroundColor: colours.card,
            color: colours.ink,
            fontFamily: "Onest_400Regular",
            fontSize: 17,
          }}
        />
        {words ? (
          <View style={{ height: 52, justifyContent: "center" }}>
            <RoundButton
              label={busy ? "Sending" : "Send comment"}
              icon={ArrowUp}
              tone="accent"
              disabled={!canSend}
              onPress={send}
            />
          </View>
        ) : null}
      </View>
    </View>
  );
}
