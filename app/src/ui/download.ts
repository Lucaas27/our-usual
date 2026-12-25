import { useRef, useState } from "react";
import { Alert } from "react-native";
import { photosNotHere, shareDiary } from "../download";
import { countOf } from "../places";
import { useTheme } from "../theme";

/** "Download my diary": says what the file holds, makes it, and opens the share sheet. */
export function useDownload() {
  const { isDark } = useTheme();
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const look = { userInterfaceStyle: isDark ? "dark" : "light" } as const;

  const make = async () => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    try {
      await shareDiary();
    } catch (error) {
      console.error(error);
      Alert.alert(
        "Your file wasn’t made",
        "Check that your phone has space, then try again.",
        undefined,
        look,
      );
    } finally {
      running.current = false;
      setBusy(false);
    }
  };

  const ask = () =>
    Alert.alert(
      "Download my diary",
      [
        "One file with the visits, places to try and photos on this phone, and your own lists. It’s a copy to keep: TasteDiary can’t read it back in.",
        "It has your private notes and the names of who you were with, so choose where it goes with care.",
        ...missingWords(photosNotHere()),
      ].join("\n\n"),
      [
        { text: "Cancel", style: "cancel" },
        { text: "Make the file", onPress: () => void make() },
      ],
      look,
    );

  return { busy, ask };
}

function missingWords({ coming, lost }: ReturnType<typeof photosNotHere>) {
  const words = [];
  if (coming > 0) {
    words.push(
      `${countOf(coming, "photo")} ${coming === 1 ? "isn’t" : "aren’t"} on this phone yet, so ${coming === 1 ? "it" : "they"} won’t be in it. To have everything, wait until your photos have arrived from your account.`,
    );
  }
  if (lost > 0) {
    words.push(
      `${countOf(lost, "photo")} can’t be found on this phone, so ${lost === 1 ? "it" : "they"} won’t be in it.`,
    );
  }
  return words;
}
