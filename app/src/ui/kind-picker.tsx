import { View } from "react-native";
import { type Kind, kinds } from "../places";
import { Button } from "./button";
import { Text } from "./text";

export function KindPicker({
  kind,
  onKind,
}: {
  kind: Kind | undefined;
  onKind: (kind: Kind) => void;
}) {
  return (
    <View style={{ gap: 10 }}>
      <Text accessibilityRole="header" weight={600} size={17}>
        What kind of place?
      </Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {kinds.map((option) => (
          <Button
            key={option}
            label={option}
            tone={kind === option ? "accent" : "card"}
            selected={kind === option}
            height={44}
            onPress={() => onKind(option)}
          />
        ))}
      </View>
    </View>
  );
}
