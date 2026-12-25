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
  onBack,
  footer,
  children,
}: {
  title: string;
  /** For when a link opened this page with nothing behind it. */
  backTo?: "/profile" | "/settings";
  /** Instead of `backTo`, for a page that isn't a screen of its own. */
  onBack?: () => void;
  /** Stays in sight below the rest, such as the button that sends a form. */
  footer?: ReactNode;
  children: ReactNode;
}) {
  const { colours } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  return (
    <View style={{ flex: 1, backgroundColor: colours.background }}>
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        keyboardShouldPersistTaps="handled"
        style={{ flex: 1 }}
        contentContainerStyle={[
          styles.body,
          { paddingTop: insets.top + 4, paddingBottom: footer ? 16 : insets.bottom + 24 },
        ]}
      >
        <RoundButton
          label="Back"
          icon={ChevronLeft}
          onPress={
            onBack ?? (() => (router.canGoBack() ? router.back() : router.replace(backTo ?? "/")))
          }
        />
        <Text accessibilityRole="header" weight={600} size={30} style={{ lineHeight: 36 }}>
          {title}
        </Text>
        {children}
      </ScrollView>
      {footer ? (
        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
          {footer}
        </View>
      ) : null}
    </View>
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
  footer: { gap: 14, paddingHorizontal: 20, paddingTop: 12 },
  group: { borderRadius: 22, paddingHorizontal: 16 },
});
