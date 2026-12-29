// The commands of a proposal are read before it is applied, by the same rule as those of Run.
import { useRef, useState } from "react";

import {
  type Command,
  isBeingRead,
  lookAt,
  type Seen,
  unreadOf,
  withSight,
} from "../bars/read-commands.ts";
import { useLooks } from "../bars/use-looks.ts";
import { goTo, readableAt, sightsOf } from "../bars/use-to-read.ts";

const proposedAt = (page: Element, command: Command) =>
  readableAt(page.querySelector(`[data-proposed="${CSS.escape(command.stepId)}"] code`), command);

/**
 * Knows which of these commands stood in clear sight long enough. It gives a function that says whether
 * all of them did before this press, and else leads to the first one that did not.
 */
export function useReadFirst(commands: readonly Command[]): () => boolean {
  // What lies over a command can stand anywhere on the page.
  const page = useRef<HTMLElement>(document.body);
  const [seen, setSeen] = useState<Seen>(new Map());
  // Two looks can come before the page is drawn again, and the second goes on from the first.
  const last = useRef({ seen, clock: { time: 0, lookedAt: 0 } });
  const look = (element: Element) => {
    const { seen: before, clock } = last.current;
    const found = sightsOf(element, unreadOf(commands, before), proposedAt);
    const next = lookAt(clock, found.at);
    const now = withSight(before, found.sight, next.time);
    last.current = { seen: now, clock: next };
    setSeen(now);
    return { now, isCovered: found.isCovered };
  };
  useLooks(page, unreadOf(commands, seen).length > 0, (element) => {
    const { now, isCovered } = look(element);
    return isCovered || isBeingRead(now);
  });
  return () => {
    const { now } = look(page.current);
    const [first] = unreadOf(commands, now);
    if (!first) return true;
    const place = proposedAt(page.current, first);
    if (place) goTo(place, page.current, null, first, now);
    return false;
  };
}
