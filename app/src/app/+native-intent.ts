import { isShareAddress } from "../from-other-apps";

/** Something shared from another app opens its own screen, on top of whatever is there. */
export const redirectSystemPath = ({ path, initial }: { path: string; initial: boolean }) =>
  !isShareAddress(path) ? path : initial ? "/" : null;
