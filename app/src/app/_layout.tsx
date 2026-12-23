import {
  Onest_400Regular,
  Onest_500Medium,
  Onest_600SemiBold,
  Onest_700Bold,
  useFonts,
} from "@expo-google-fonts/onest";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { useEffect } from "react";
import { clearLeftoverPhotos } from "../photos";
import { ThemeProvider, useTheme } from "../theme";

// A link straight to another screen still gets the list behind it.
export const unstable_settings = { anchor: "index" };

void SplashScreen.preventAutoHideAsync();

function Screens() {
  const { colours, isDark } = useTheme();
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        statusBarStyle: isDark ? "light" : "dark",
        contentStyle: { backgroundColor: colours.background },
      }}
    >
      <Stack.Screen name="index" />
      <Stack.Screen name="place/[id]" />
      <Stack.Screen name="log" options={{ presentation: "modal" }} />
      <Stack.Screen name="want" options={{ presentation: "modal" }} />
      <Stack.Screen name="credits" options={{ presentation: "modal" }} />
    </Stack>
  );
}

export default function RootLayout() {
  const [loaded, error] = useFonts({
    Onest_400Regular,
    Onest_500Medium,
    Onest_600SemiBold,
    Onest_700Bold,
  });
  // If the font fails, the phone's own font is better than a blank screen.
  const ready = loaded || error !== null;

  useEffect(clearLeftoverPhotos, []);

  useEffect(() => {
    if (ready) SplashScreen.hide();
  }, [ready]);

  if (!ready) return null;
  return (
    <ThemeProvider>
      <Screens />
    </ThemeProvider>
  );
}
