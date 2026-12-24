import { StyleSheet, View } from "react-native";
import { type SharedList, showMine } from "../lists";
import { countOf } from "../places";
import { useTheme } from "../theme";
import { Button } from "./button";
import { Text } from "./text";
import { useWork } from "./work";

/** Asks someone in a list that its owner made public. Until they answer, nothing of theirs shows. */
export function PublicQuestion({ list, visits }: { list: SharedList; visits: number }) {
  const { colours } = useTheme();
  const { busy, problem, run } = useWork();
  const owner = list.people.find(({ id }) => id === list.ownerId)?.name ?? "Someone";
  const yours = visits > 0 ? `Your ${countOf(visits, "visit")}, name and photo are` : "You are";
  const answer = (shown: boolean) => run(() => showMine(list.id, shown));
  return (
    <View style={[styles.card, { backgroundColor: colours.card }]}>
      <Text accessibilityRole="header" weight={600} size={18}>
        {owner} made this list public
      </Text>
      <Text style={{ lineHeight: 24 }}>
        Anyone in TasteDiary can find it. {yours} hidden from them unless you say yes. They would
        also see what you add later, your comments, and any notes you share.
      </Text>
      {problem ? (
        <Text accessibilityRole="alert" weight={600}>
          {problem}
        </Text>
      ) : null}
      <View style={styles.answers}>
        <Button
          label="Keep hidden"
          tone="float"
          height={48}
          disabled={busy}
          onPress={() => answer(false)}
          style={styles.answer}
        />
        <Button
          label="Show mine"
          height={48}
          disabled={busy}
          onPress={() => answer(true)}
          style={styles.answer}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: 12, marginHorizontal: 20, marginBottom: 24, padding: 18, borderRadius: 22 },
  // Side by side while they fit, and one above the other in large text.
  answers: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  answer: { flexGrow: 1, borderRadius: 16 },
});
