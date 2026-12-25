import {
  Onest_400Regular,
  Onest_500Medium,
  Onest_600SemiBold,
  Onest_700Bold,
  useFonts,
} from "@expo-google-fonts/onest";
import { type ErrorBoundaryProps, Stack, useRouter } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { refreshAccount } from "../account";
import { openDiary, startProblem } from "../db";
import { watchForErrors } from "../last-error";
import { useNotices } from "../notices";
import { clearLeftoverPhotos } from "../photos";
import { reloadPlaces, today } from "../places";
import { asksForRules } from "../rules";
import { startSync } from "../sync";
import { ThemeProvider, useTheme } from "../theme";
import { useSuspensionAlert } from "../ui/suspension";
import { BrokenApp, BrokenScreen, CannotStart } from "../ui/broken";
import { useStartQuestion } from "../ui/unsaved";
import { useIsTooOld } from "../version";

// A link straight to another screen still gets the list behind it.
// If a screen breaks, only that screen says so. The menu stays, and so do the screens behind it.
export const unstable_settings = { anchor: "(tabs)", screenErrorBoundary: BrokenScreen };

/** For everything around the screens. */
export function ErrorBoundary(props: ErrorBoundaryProps) {
  return (
    <ThemeProvider>
      <BrokenApp {...props} />
    </ThemeProvider>
  );
}

void SplashScreen.preventAutoHideAsync();
watchForErrors();

function Screens() {
  const { colours, isDark } = useTheme();
  useNotices();
  useSuspensionAlert();
  useStartQuestion();
  const router = useRouter();
  const isTooOld = useIsTooOld();
  useEffect(() => {
    if (isTooOld) router.push("/update");
  }, [isTooOld, router]);

  useEffect(clearLeftoverPhotos, []);
  useEffect(startSync, []);
  useEffect(() => {
    void refreshAccount().then((isFresh) => {
      if (isFresh && asksForRules()) router.push("/rules");
    });
  }, [router]);

  // Opened again on another day, the lists would still say "Today" for an earlier visit.
  useEffect(() => {
    let shown = today();
    const back = AppState.addEventListener("change", (state) => {
      if (state !== "active" || today() === shown) return;
      shown = today();
      reloadPlaces();
    });
    return () => back.remove();
  }, []);

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        statusBarStyle: isDark ? "light" : "dark",
        contentStyle: { backgroundColor: colours.background },
      }}
    >
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="place/[id]" />
      <Stack.Screen name="list/[id]/index" />
      <Stack.Screen name="list/[id]/place/[key]" />
      <Stack.Screen name="settings" />
      <Stack.Screen name="blocked" />
      <Stack.Screen name="contact" />
      <Stack.Screen name="notifications" />
      <Stack.Screen name="welcome" options={{ animation: "fade" }} />
      <Stack.Screen
        name="update"
        options={{ presentation: "fullScreenModal", animation: "fade" }}
      />
      <Stack.Screen name="sign-in" options={{ presentation: "modal" }} />
      {/* Only an answer closes it, because a new account can't go on without one. */}
      <Stack.Screen name="rules" options={{ presentation: "modal", gestureEnabled: false }} />
      <Stack.Screen name="name" options={{ presentation: "modal" }} />
      <Stack.Screen name="search" options={{ animation: "fade" }} />
      <Stack.Screen name="log" options={{ presentation: "modal" }} />
      <Stack.Screen name="visit/[id]" options={{ presentation: "modal" }} />
      <Stack.Screen name="want" options={{ presentation: "modal" }} />
      <Stack.Screen name="public/[id]/index" />
      <Stack.Screen name="public/[id]/place/[key]" />
      <Stack.Screen name="person/[id]" />
      <Stack.Screen name="share/[id]" options={{ presentation: "modal" }} />
      <Stack.Screen name="join" />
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
  const [problem, setProblem] = useState(startProblem);

  useEffect(() => {
    if (ready) SplashScreen.hide();
  }, [ready]);

  if (!ready) return null;
  return (
    <GestureHandlerRootView>
      {/* A new one once the diary opens, because it reads the look someone chose from there. */}
      <ThemeProvider key={problem ? "closed" : "open"}>
        {problem ? (
          <CannotStart
            retry={() => {
              openDiary();
              setProblem(startProblem());
            }}
          />
        ) : (
          <Screens />
        )}
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}
