// Stands in for the router of the app, which asks before a page with unsaved changes is left.
import { useEffect, useState } from "react";

import { type Host, LeaveQuestion } from "../src/index.ts";

type GuardProps = Parameters<Extract<Host["LeaveGuard"], (...props: never) => unknown>>[0];

interface Guard {
  readonly isUnsaved: () => boolean;
  readonly ask: (leave: () => void) => void;
}
let guard: Guard | null = null;

/** Goes at once, or after the question. `template` is the one that the way leads to. */
export function guarded(template: string | null, go: () => void): void {
  const here = new URLSearchParams(location.search).get("template");
  if (guard?.isUnsaved() && template !== here) guard.ask(go);
  else go();
}

/** The question, while a way out of the page waits for it. */
export function LeaveGuard({ isUnsaved, isSaving, onLeave }: GuardProps) {
  const [leave, setLeave] = useState<(() => void) | null>(null);
  useEffect(() => {
    guard = { isUnsaved, ask: (go) => setLeave(() => go) };
    return () => {
      guard = null;
    };
  }, [isUnsaved]);
  if (leave === null) return null;
  return (
    <LeaveQuestion
      isSaving={isSaving}
      onStay={() => setLeave(null)}
      onLeave={() => {
        setLeave(null);
        onLeave();
        leave();
      }}
    />
  );
}
