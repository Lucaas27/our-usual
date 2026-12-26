import { AccessibilityInfo } from "react-native";

let isReduced = false;
const note = (reduced: boolean) => {
  isReduced = reduced;
};
AccessibilityInfo.addEventListener("reduceMotionChanged", note);
AccessibilityInfo.isReduceMotionEnabled()
  .then(note)
  .catch(() => undefined);

/** Whether things may slide about, which they may not with Reduce Motion on. */
export const mayMove = () => !isReduced;

/** How long a map takes to move, in milliseconds. No time at all with Reduce Motion on. */
export const moveTime = () => (isReduced ? 0 : 600);
