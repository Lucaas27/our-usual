import { Star } from "lucide-react-native";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { type Group, interestedIn, interestLine, type SharedPlace } from "../list-places";
import { sayInterested } from "../lists";
import { useTheme } from "../theme";
import { Text } from "./text";
import { useWork } from "./work";

/** Who would go to a place to try, and one tap to say so or to take it back. */
export function useInterested(group: Group, place: SharedPlace) {
  const { problem, run } = useWork();
  // Shown at once, while the server hears of it.
  const [pending, setPending] = useState<boolean>();
  const { me, listId } = group;
  const { wants } = place;
  const saved = interestedIn(group, place);
  const isOn = pending ?? (me !== undefined && saved.includes(me));
  const who = group.people
    .map(({ id }) => id)
    .filter((id) => (id === me ? isOn : saved.includes(id)));
  const toggle = () =>
    run(async () => {
      setPending(!isOn);
      try {
        // Their own is the one that stays for as long as they do.
        const about = wants.find(({ personId }) => personId === me) ?? wants[0];
        const said = wants.filter(({ interested }) => me && interested?.includes(me));
        await sayInterested(listId, isOn ? said : about ? [about] : [], !isOn);
      } finally {
        setPending(undefined);
      }
    });
  return { isOn, who, toggle, problem };
}

function StarMark({ isOn, size }: { isOn: boolean; size: number }) {
  const { colours } = useTheme();
  const colour = isOn ? colours.accent : colours.muted;
  return <Star size={size} color={colour} fill={isOn ? colour : "none"} strokeWidth={2.2} />;
}

const look = (
  isOn: boolean,
  { saucer, card, accent }: Record<"saucer" | "card" | "accent", string>,
) => ({
  backgroundColor: isOn ? saucer : card,
  borderColor: isOn ? accent : card,
});

/** For a row, where only the star fits. */
export function StarButton({
  name,
  isOn,
  onPress,
}: {
  name: string;
  isOn: boolean;
  onPress: () => void;
}) {
  const { colours } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Interested, ${name}`}
      accessibilityState={{ selected: isOn }}
      onPress={onPress}
      style={[styles.button, styles.round, look(isOn, colours)]}
    >
      <StarMark isOn={isOn} size={21} />
    </Pressable>
  );
}

/** For the place's own page, with who else is. */
export function Interested({ group, place }: { group: Group; place: SharedPlace }) {
  const { colours } = useTheme();
  const { isOn, who, toggle, problem } = useInterested(group, place);
  const line = interestLine(group, who);
  return (
    <View style={styles.whole}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected: isOn }}
        onPress={toggle}
        style={[styles.button, styles.wide, look(isOn, colours)]}
      >
        <StarMark isOn={isOn} size={20} />
        <Text weight={600} size={17}>
          Interested
        </Text>
      </Pressable>
      {line ? (
        <Text size={15} colour={colours.muted} style={{ textAlign: "center" }}>
          {line}
        </Text>
      ) : null}
      {problem ? (
        <Text accessibilityRole="alert" size={15} style={{ textAlign: "center" }}>
          {problem}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  whole: { alignItems: "center", gap: 8, paddingHorizontal: 20, marginBottom: 14 },
  button: { borderWidth: 2, alignItems: "center", justifyContent: "center" },
  round: { width: 44, height: 44, borderRadius: 22 },
  wide: { minHeight: 48, borderRadius: 24, paddingHorizontal: 18, flexDirection: "row", gap: 8 },
});
