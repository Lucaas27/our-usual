import { readAccount } from "./account";
import { serverAddress } from "./server";
import { readSetting, saveSetting } from "./settings";

// The Terms and Conditions, which the code calls the rules. The server keeps their words, says who still has to accept them, and refuses what
// they can't do in public until then. The diary itself never waits for them, except in an account
// that is being made. See docs/adr/2026-12-25-rules-come-before-public.md.

/** The whole rules, as a web page that opens over the app. */
export const rulesAddress = `${serverAddress}/terms`;

/** How to report, block and stop sharing, and who to call. */
export const helpAddress = `${serverAddress}/help`;

/** Who is asked about which rules, if there are any left to accept. */
const question = () => {
  const { id, rules } = readAccount()?.profile ?? {};
  return rules ? `${id} ${rules.version}` : undefined;
};

/** Whether to show the rules without waiting for something that needs them. A no is asked once. */
export const asksForRules = () =>
  question() !== undefined &&
  (readAccount()?.profile.rules?.isNew === true || readSetting("rules-asked") !== question());

/** Remembers a no, so that only something in public asks again. */
export function noteRulesAsked() {
  const now = question();
  if (now) saveSetting("rules-asked", now);
}
