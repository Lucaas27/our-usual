import { useRouter } from "expo-router";
import { View } from "react-native";
import { useTheme } from "../theme";
import { Button } from "./button";
import { Text } from "./text";

/** Stands in for lists until someone signs in, then they come back to the screen it is on. */
export function ListsNeedAccount() {
  const { colours } = useTheme();
  const router = useRouter();
  return (
    <View style={{ gap: 10, padding: 20, borderRadius: 24, backgroundColor: colours.card }}>
      <Text accessibilityRole="header" weight={600} size={20}>
        Lists need an account
      </Text>
      <Text colour={colours.muted} style={{ lineHeight: 24 }}>
        Put some of your visits in a list, and share it with people you choose. An account is how
        they know it’s you. Your diary works without one.
      </Text>
      <Button
        label="Sign in or create an account"
        maxFontSizeMultiplier={1.3}
        onPress={() => router.push({ pathname: "/sign-in", params: { then: "back" } })}
        style={{ borderRadius: 18, marginTop: 8 }}
      />
    </View>
  );
}
