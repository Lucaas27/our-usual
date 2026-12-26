const live = "https://tastediary.lucasgomes.dev";
const test = "https://tastediary-staging.lucasggomees.workers.dev";

/**
 * Builds for people use the live server, and builds for development use the test one, so that trying
 * things out never touches a real diary. EXPO_PUBLIC_SERVER names another, such as one on this Mac.
 *
 * Cloudflare keeps the address of each request to the live one for up to 31 days. So nothing that
 * says where someone is, or that lets someone in, may be in an address: send it in a body. The server
 * turns down the ones we know of there, in server/src/own-address.ts.
 */
export const serverAddress = process.env.EXPO_PUBLIC_SERVER ?? (__DEV__ ? test : live);

/**
 * Only for the files of UK places, whose addresses name the area someone looks at. It is the same
 * live server, at an address where Cloudflare keeps no such record.
 */
export const placesAddress =
  process.env.EXPO_PUBLIC_SERVER ??
  (__DEV__ ? test : "https://tastediary.lucasggomees.workers.dev");
