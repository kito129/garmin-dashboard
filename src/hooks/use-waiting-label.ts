import { useEffect, useState } from "react";

const SLOW_AFTER_MS = 5_000;

// Before the first word arrives Ollama may be loading the model (tens of seconds) or busy with
// another request; say so instead of showing a frozen spinner.
export function useWaitingLabel(waiting: boolean) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
    return () => {
      clearTimeout(timer);
      setSlow(false);
    };
  }, [waiting]);
  return slow ? "The model may be loading or busy with another request…" : "Waiting for the model…";
}
