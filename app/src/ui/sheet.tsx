import type { ReactNode } from "react";
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../theme";
import { Text } from "./text";

type Props = { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode };

/** A panel that comes up from the bottom, over a dimmed screen. Tapping outside closes it. */
export function Sheet(props: Props) {
  return (
    <Modal transparent animationType="fade" onRequestClose={props.onClose}>
      <SafeAreaProvider>
        <Panel {...props} />
      </SafeAreaProvider>
    </Modal>
  );
}

function Panel({ title, onClose, children, footer }: Props) {
  const { colours } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView behavior="padding" style={styles.screen}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Close"
        onPress={onClose}
        style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(8, 10, 18, 0.62)" }]}
      />
      <View
        accessibilityViewIsModal
        style={[
          styles.panel,
          {
            backgroundColor: colours.background,
            marginTop: insets.top + 24,
            paddingBottom: Math.max(insets.bottom, 20),
          },
        ]}
      >
        <Text accessibilityRole="header" weight={600} size={24}>
          {title}
        </Text>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          style={{ flexGrow: 0, flexShrink: 1 }}
          contentContainerStyle={{ gap: 10 }}
        >
          {children}
        </ScrollView>
        {footer}
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, justifyContent: "flex-end" },
  panel: {
    flexShrink: 1,
    paddingTop: 24,
    paddingHorizontal: 20,
    gap: 16,
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
  },
});
