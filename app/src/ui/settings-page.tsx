import { useRouter } from "expo-router";
import { ChevronLeft } from "lucide-react-native";
import { Children, type ReactNode } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../theme";
import { RoundButton } from "./button";
import { Text } from "./text";

/** Settings, and each page inside it. */
export function SettingsPage({
  title,
  backTo,
  children,
}: {
  title: string;
  /** For when a link opened this page with nothing behind it. */
  backTo: "/profile" | "/settings";
  children: ReactNode;
}) {
  const { colours } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  return (
    <ScrollView
      contentInsetAdjustmentBehavior="never"
      keyboardShouldPersistTaps="handled"
      style={{ flex: 1, backgroundColor: colours.background }}
      contentContainerStyle={[
        styles.body,
        { paddingTop: insets.top + 4, paddingBottom: insets.bottom + 24 },
      ]}
    >
      <RoundButton
        label="Back"
        icon={ChevronLeft}
        onPress={() => (router.canGoBack() ? router.back() : router.replace(backTo))}
      />
      <Text accessibilityRole="header" weight={600} size={30} style={{ lineHeight: 36 }}>
        {title}
      </Text>
      {children}
    </ScrollView>
  );
}

/** Rows on one card, with a line between them. */
export function SettingsGroup({ children }: { children: ReactNode }) {
  const { colours } = useTheme();
  return (
    <View style={[styles.group, { backgroundColor: colours.card }]}>
      {Children.toArray(children).map((row, index) => (
        <View key={index} style={index > 0 && { borderTopWidth: 1, borderColor: colours.saucer }}>
          {row}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  body: { flexGrow: 1, gap: 16, paddingHorizontal: 20 },
  group: { borderRadius: 22, paddingHorizontal: 16 },
});
