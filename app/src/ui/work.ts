import { useRef, useState } from "react";
import { router } from "expo-router";
import { AccountProblem, readAccount, refreshAccount } from "../account";

/** What went wrong, in words for the person. */
export function wordsFor(error: unknown) {
  if (error instanceof AccountProblem) return error.message;
  console.error(error);
  return "That didn’t work. Please try again.";
}

/** Runs one thing at a time, and keeps the words for what went wrong. */
export function useWork() {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const running = useRef(false);
  const run = async (work: () => Promise<void>) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setProblem(undefined);
    try {
      await work();
    } catch (error) {
      setProblem(wordsFor(error));
      if (error instanceof AccountProblem && error.reason === "rules_first") {
        // They may have changed since this phone last heard.
        await refreshAccount();
        if (readAccount()?.profile.rules) router.push("/rules");
      }
    } finally {
      running.current = false;
      setBusy(false);
    }
  };
  return { busy, problem, run: (work: () => Promise<void>) => void run(work) };
}
