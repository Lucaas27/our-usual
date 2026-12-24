import * as Apple from "expo-apple-authentication";
import { ActivityIndicator, Pressable, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import type { Provider } from "../sign-in";
import { useTheme } from "../theme";
import { Text } from "./text";

const height = 56;

/** Apple's own button, and Google's drawn to its rules for colour and wording. */
export function SignInButtons({
  busy,
  onPress,
}: {
  busy?: Provider;
  onPress: (provider: Provider) => void;
}) {
  const { colours, isDark } = useTheme();
  const google = isDark
    ? { background: "#131314", border: "#8E918F", ink: "#E3E3E3" }
    : { background: "#FFFFFF", border: "#747775", ink: "#1F1F1F" };
  return (
    <View style={{ gap: 10, opacity: busy ? 0.6 : 1 }} pointerEvents={busy ? "none" : "auto"}>
      <Apple.AppleAuthenticationButton
        buttonType={Apple.AppleAuthenticationButtonType.SIGN_IN}
        buttonStyle={
          isDark
            ? Apple.AppleAuthenticationButtonStyle.WHITE
            : Apple.AppleAuthenticationButtonStyle.BLACK
        }
        cornerRadius={18}
        style={{ height }}
        onPress={() => onPress("apple")}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ busy: busy === "google" }}
        onPress={() => onPress("google")}
        style={({ pressed }) => ({
          minHeight: height,
          borderRadius: 18,
          borderWidth: 1,
          borderColor: google.border,
          backgroundColor: google.background,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 10,
          opacity: pressed ? 0.8 : 1,
        })}
      >
        <GoogleMark />
        <Text weight={500} size={20} colour={google.ink} maxFontSizeMultiplier={1.3}>
          Sign in with Google
        </Text>
      </Pressable>
      {busy ? (
        <ActivityIndicator color={colours.accent} style={{ position: "absolute", inset: 0 }} />
      ) : null}
    </View>
  );
}

function GoogleMark() {
  return (
    <Svg width={20} height={20} viewBox="0 0 48 48">
      <Path
        fill="#4285F4"
        d="M45.1 24.5c0-1.600-.1-3.100-.4-4.500H24v8.500h11.800c-.5 2.800-2.100 5.100-4.400 6.700v5.500h7.100c4.200-3.800 6.600-9.500 6.600-16.200z"
      />
      <Path
        fill="#34A853"
        d="M24 46c6 0 11-2 14.600-5.300l-7.100-5.500c-2 1.300-4.500 2.100-7.500 2.100-5.700 0-10.600-3.900-12.300-9.100H4.300v5.700C7.900 41.100 15.400 46 24 46z"
      />
      <Path
        fill="#FBBC05"
        d="M11.700 28.200c-.4-1.300-.7-2.700-.7-4.200s.2-2.900.7-4.200v-5.700H4.300C2.800 17.100 2 20.400 2 24s.8 6.900 2.300 9.900z"
      />
      <Path
        fill="#EA4335"
        d="M24 10.700c3.200 0 6.100 1.100 8.400 3.300l6.300-6.300C35 4.200 30 2 24 2 15.400 2 7.900 6.900 4.300 14.100l7.400 5.700c1.700-5.200 6.600-9.100 12.300-9.100z"
      />
    </Svg>
  );
}
