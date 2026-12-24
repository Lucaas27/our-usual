import { type ReactNode, useState } from "react";
import { KeyboardAvoidingView, useWindowDimensions, View } from "react-native";
import { useTheme } from "../theme";

/**
 * A whole screen that shrinks to stay above the keyboard, with any button at its foot. A screen that
 * opens as a card starts below the top of the phone, and React Native doesn't allow for that itself.
 */
export function AboveKeyboard({ children }: { children: ReactNode }) {
  const { colours } = useTheme();
  const { height } = useWindowDimensions();
  const [own, setOwn] = useState(height);
  return (
    <View
      testID="above-keyboard"
      onLayout={({ nativeEvent }) => setOwn(nativeEvent.layout.height)}
      style={{ flex: 1, backgroundColor: colours.background }}
    >
      <KeyboardAvoidingView
        behavior="padding"
        // A card reaches the foot of the phone, so whatever it lacks in height is above it.
        keyboardVerticalOffset={Math.max(height - own, 0)}
        style={{ flex: 1 }}
      >
        {children}
      </KeyboardAvoidingView>
    </View>
  );
}
