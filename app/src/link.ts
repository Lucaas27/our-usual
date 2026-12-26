import { Alert, Linking } from "react-native";
import { dismissBrowser, openBrowserAsync, WebBrowserPresentationStyle } from "expo-web-browser";

const cannotOpen = (what: string) =>
  Alert.alert("That didn’t work", `${what} couldn’t be opened. Try again in a while.`);

/** Opens a web page over the app, so that nobody is sent away from it. Closing it leads back here. */
export const openPage = (address: string) =>
  openBrowserAsync(address, { presentationStyle: WebBrowserPresentationStyle.PAGE_SHEET }).catch(
    () => cannotOpen("The page"),
  );

/** Closes the web page over the app, if there is one. */
export const closePage = () =>
  dismissBrowser().then(
    () => undefined,
    () => undefined,
  );

/** Hands over to another app that someone asked for, such as a map, and says so if it can't. */
export const openApp = (address: string, what: string) =>
  Linking.openURL(address).catch(() => cannotOpen(what));
