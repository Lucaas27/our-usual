import {
  createContext,
  type ReactNode,
  use,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import { Appearance } from "react-native";
import { readSetting, saveSetting } from "./settings";

const dark = {
  background: "#171B27",
  ink: "#F3F5FB",
  card: "#222838",
  float: "#2B3245",
  muted: "#A9B1C6",
  accent: "#AEBBFF",
  onAccent: "#161C3D",
  saucer: "#343D54",
  /** Stands out from the map where `saucer` would sink into it. */
  pinSaucer: "#4A5573",
  highlight: "#F0B45F",
  onHighlight: "#2A1A05",
  danger: "#FF8A80",
};

type Colours = typeof dark;

const light: Colours = {
  background: "#FFFFFF",
  ink: "#171C2B",
  card: "#F2F4F9",
  float: "#FFFFFF",
  muted: "#59627A",
  accent: "#3B4CC0",
  onAccent: "#FFFFFF",
  saucer: "#E3E7F1",
  pinSaucer: "#C9D0E2",
  highlight: "#F0B45F",
  onHighlight: "#2A1A05",
  danger: "#B3261E",
};

/** On photos and on the blue that stands in for one, in dark and light alike. */
export const onPicture = {
  blue: "#3B4CC0",
  ink: "#FFFFFF",
  button: "rgba(15, 18, 28, 0.5)",
  dark: "#0F121C",
};

export type Look = "dark" | "light";

/** The screens that say something is wrong need colours too, even when the diary can't be read. */
function savedLook(): Look {
  try {
    return readSetting("look") === "light" ? "light" : "dark";
  } catch {
    return "dark";
  }
}

type Theme = { colours: Colours; isDark: boolean; look: Look; setLook: (look: Look) => void };

const ThemeContext = createContext<Theme | undefined>(undefined);

export function ThemeProvider({
  children,
  initialLook = savedLook(),
}: {
  children: ReactNode;
  initialLook?: Look;
}) {
  const [look, setLook] = useState(initialLook);
  const chooseLook = useCallback((chosen: Look) => {
    setLook(chosen);
    saveSetting("look", chosen);
  }, []);
  // For what the phone draws over the app, such as a web page. It would follow the phone otherwise.
  useEffect(() => Appearance.setColorScheme(look), [look]);
  const isDark = look === "dark";
  const theme = useMemo(
    () => ({ colours: isDark ? dark : light, isDark, look, setLook: chooseLook }),
    [isDark, look, chooseLook],
  );
  return <ThemeContext value={theme}>{children}</ThemeContext>;
}

export function useTheme() {
  const theme = use(ThemeContext);
  if (!theme) throw new Error("useTheme needs a ThemeProvider above it");
  return theme;
}

export const floatShadow = { boxShadow: "0 6px 20px rgba(8, 11, 20, 0.28)" };
