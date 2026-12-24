import { View } from "react-native";
import { dateName, today } from "../places";
import { useTheme } from "../theme";
import { Button } from "./button";
import { Text } from "./text";

/** "today at 14:05", or the day for an earlier one. */
function whenName(at: number) {
  const date = new Date(at * 1000);
  const day = dateName(today(date));
  return day === "today"
    ? `today at ${date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`
    : day;
}

/** Why the list can't be brought up to date, and how old what's here is. */
export function ListNotice({
  problem,
  asOf,
  onRetry,
}: {
  problem: string;
  asOf?: number;
  onRetry: () => void;
}) {
  const { colours } = useTheme();
  return (
    <View
      style={{
        marginHorizontal: 20,
        marginBottom: 22,
        padding: 16,
        gap: 12,
        borderRadius: 18,
        backgroundColor: colours.card,
      }}
    >
      <Text accessibilityRole="alert">
        {asOf === undefined ? problem : `${problem} This is the list from ${whenName(asOf)}.`}
      </Text>
      <Button
        label="Try again"
        tone="float"
        height={44}
        onPress={onRetry}
        style={{ alignSelf: "flex-start" }}
      />
    </View>
  );
}
