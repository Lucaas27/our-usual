import { useRef, useState } from "react";
import { AccountProblem } from "../account";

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
      if (error instanceof AccountProblem) setProblem(error.message);
      else {
        console.error(error);
        setProblem("That didn’t work. Please try again.");
      }
    } finally {
      running.current = false;
      setBusy(false);
    }
  };
  return { busy, problem, run: (work: () => Promise<void>) => void run(work) };
}
