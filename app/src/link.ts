import { Alert, Linking } from "react-native";

/** Opens something outside the app, and says so if the phone can't. */
export const openLink = (address: string, what = "The page") =>
  Linking.openURL(address).catch(() =>
    Alert.alert("That didn’t work", `${what} couldn’t be opened. Try again in a while.`),
  );
