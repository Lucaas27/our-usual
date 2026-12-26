import { usePathname } from "expo-router";
import { type ReactNode, useEffect, useRef } from "react";
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../theme";
import { Text } from "./text";

type Props = {
  title: string;
  /** A smaller line under the title. */
  about?: string;
  onClose: () => void;
  /** When another screen opens under this, if closing would ask something. */
  onLeave?: () => void;
  children: ReactNode;
  footer?: ReactNode;
};

/** A panel that comes up from the bottom, over a dimmed screen. Tapping outside closes it. */
export function Sheet(props: Props) {
  const { onClose, onLeave = onClose } = props;
  const pathname = usePathname();
  const under = useRef(pathname);
  // Something shared from another app, or an invitation link, can open a screen while this is up.
  // It would be hidden behind this.
  useEffect(() => {
    if (under.current === pathname) return;
    under.current = pathname;
    onLeave();
  }, [pathname, onLeave]);
  return (
    <Modal transparent animationType="fade" onRequestClose={props.onClose}>
      <SafeAreaProvider>
        <Panel {...props} />
      </SafeAreaProvider>
    </Modal>
  );
}

function Panel({ title, about, onClose, children, footer }: Props) {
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
        // The two-finger Z that closes things with VoiceOver, which can't reach the dimmed screen.
        onAccessibilityEscape={onClose}
        style={[
          styles.panel,
          {
            backgroundColor: colours.background,
            marginTop: insets.top + 24,
            paddingBottom: Math.max(insets.bottom, 20),
          },
        ]}
      >
        <View style={{ gap: 2 }}>
          <Text accessibilityRole="header" weight={600} size={24}>
            {title}
          </Text>
          {about ? <Text colour={colours.muted}>{about}</Text> : null}
        </View>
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
