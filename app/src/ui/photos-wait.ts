import type { PhotosWait } from "../account";
import { dateName, today } from "../places";

/** Why photos wait, with the day it ends. Nothing once that has passed, whatever was last heard. */
export function waitFrom(wait: PhotosWait | null | undefined) {
  if (!wait || wait.why === "reported") return wait ?? undefined;
  if (wait.until * 1000 <= Date.now()) return undefined;
  const day = dateName(today(new Date(wait.until * 1000)));
  return { why: wait.why, day: day === "today" ? "later today" : day };
}
