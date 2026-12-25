import { useEffect, useState } from "react";

// Both events come when the person goes back to a tab of another window.
const together = 1000;

/** Counts up each time the person comes back to this window or tab. */
export function useComesToFront(): number {
  const [times, setTimes] = useState(0);
  useEffect(() => {
    let last = -together;
    const cameBack = () => {
      const now = performance.now();
      if (document.visibilityState !== "visible" || now - last < together) return;
      last = now;
      setTimes((count) => count + 1);
    };
    window.addEventListener("focus", cameBack);
    document.addEventListener("visibilitychange", cameBack);
    return () => {
      window.removeEventListener("focus", cameBack);
      document.removeEventListener("visibilitychange", cameBack);
    };
  }, []);
  return times;
}
