import {
  launchCameraAsync,
  launchImageLibraryAsync,
  requestCameraPermissionsAsync,
} from "expo-image-picker";
import { Alert } from "react-native";
import { AccountProblem, removePhoto, savePhoto } from "../account";
import { clearOriginals } from "../photos";
import { useTheme } from "../theme";

/** Asks where a photo of the person should come from, then saves it to their account. */
export function useProfilePhoto(run: (work: () => Promise<void>) => void) {
  const { isDark } = useTheme();
  const pick = (from: "camera" | "library") =>
    run(async () => {
      if (from === "camera" && !(await requestCameraPermissionsAsync()).granted) {
        throw new AccountProblem("The camera is off for TasteDiary. Turn it on in Settings.");
      }
      const options = { mediaTypes: "images", allowsEditing: true, aspect: [1, 1] } as const;
      try {
        const { assets } =
          from === "camera"
            ? await launchCameraAsync({ ...options, aspect: [1, 1] })
            : await launchImageLibraryAsync({ ...options, aspect: [1, 1] });
        if (assets?.[0]) await savePhoto(assets[0].uri);
      } finally {
        clearOriginals();
      }
    });
  return (hasPhoto: boolean) =>
    Alert.alert(
      "A photo of you",
      undefined,
      [
        { text: "Take a photo", onPress: () => pick("camera") },
        { text: "Choose from library", onPress: () => pick("library") },
        ...(hasPhoto
          ? [
              {
                text: "Remove photo",
                style: "destructive" as const,
                onPress: () => run(removePhoto),
              },
            ]
          : []),
        { text: "Cancel", style: "cancel" as const },
      ],
      { cancelable: true, userInterfaceStyle: isDark ? "dark" : "light" },
    );
}
