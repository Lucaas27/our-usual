const live = "https://tastediary.lucasggomees.workers.dev";
const test = "https://tastediary-staging.lucasggomees.workers.dev";

/**
 * Builds for people use the live server, and builds for development use the test one, so that trying
 * things out never touches a real diary. EXPO_PUBLIC_SERVER names another, such as one on this Mac.
 */
export const serverAddress = process.env.EXPO_PUBLIC_SERVER ?? (__DEV__ ? test : live);
