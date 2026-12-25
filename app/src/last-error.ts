import { File, Paths } from "expo-file-system";
import { Platform } from "react-native";
import { version } from "./version";

// What went wrong last, kept on this phone until the next start offers to send it. It never goes by
// itself. An error's own words can hold a note, a place, a name or an address of a file, so they are
// never kept: only what our code and the phone wrote, picked out piece by piece.

const mostSteps = 20;

const kinds = /^(?:(?:Aggregate|Eval|Range|Reference|Syntax|Type|URI)?Error|Invariant Violation)$/;
/** A native library's own name for a problem, such as ERR_INTERNAL_SQLITE_ERROR. */
const codes = /^ERR_[A-Z_]{1,60}$/;
/** One step of a stack: the function's name, if it has one, and where it is in the app's code. */
const steps =
  /^\s*at (?:(?:async |new )?([A-Za-z_$][\w$.]{0,60}) \()?\S.*bundle\S*?:(\d+):(\d+)\)?$/;

/** The error's kind, where in the code it was, and which versions. Nothing else, whatever it says. */
export function describeError(error: unknown) {
  const { name, message, stack, code } = (
    typeof error === "object" && error !== null ? error : {}
  ) as Record<string, unknown>;
  const kind = typeof name === "string" && kinds.test(name) ? name : "Error";
  const known = typeof code === "string" && codes.test(code) ? ` ${code}` : "";
  return [
    kind + known,
    `TasteDiary ${numbers(version())}, iOS ${numbers(Platform.Version)}`,
    ...stepsIn(stack, message),
  ].join("\n");
}

const numbers = (value: unknown) =>
  /^[\d.]{1,20}$/.test(String(value)) ? String(value) : "unknown";

function stepsIn(stack: unknown, message: unknown) {
  if (typeof stack !== "string" || typeof message !== "string") return [];
  // The stack starts with the message, and a line of someone's note could look like a step. If the
  // message can't be found, there is no telling where it ends.
  const start = message === "" ? /^\w*Error(?=\n)/.exec(stack)?.[0].length : endOf(message, stack);
  if (start === undefined) return [];
  return stack
    .slice(start)
    .split("\n")
    .flatMap((line) => {
      const [, name = "", row, column] = steps.exec(line) ?? [];
      return row ? [`${name} ${row}:${column}`.trim()] : [];
    })
    .slice(0, mostSteps);
}

function endOf(message: string, stack: string) {
  const at = stack.indexOf(message);
  return at < 0 ? undefined : at + message.length;
}

// A file, because the database may be what is broken. It is in the cache, so it is in no backup.
const file = () => new File(Paths.cache, "last-error.txt");
let last: string | undefined;
/** What is in the file went wrong since this start, so it is for the next one to ask about. */
let isFromNow = false;

export function noteError(error: unknown) {
  try {
    file().writeSync(describeError(error));
    isFromNow = true;
  } catch (problem) {
    console.error(problem);
  }
}

/** What went wrong before this start, once. After that it is only in `lastError`. */
export function takeLastError() {
  try {
    if (isFromNow || !file().exists) return undefined;
    last = file().textSync();
    file().delete();
    return last;
  } catch (problem) {
    console.error(problem);
    return undefined;
  }
}

/** Until the app closes, or someone sends it. */
export const lastError = () => last;
export function forgetLastError() {
  last = undefined;
}

let isWatching = false;

/** Notes any error that is about to close the app. */
export function watchForErrors() {
  if (isWatching) return;
  isWatching = true;
  const before = ErrorUtils.getGlobalHandler();
  ErrorUtils.setGlobalHandler((error: unknown, isFatal) => {
    if (isFatal) noteError(error);
    before(error, isFatal);
  });
}
