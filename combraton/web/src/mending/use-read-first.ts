// What a proposal would do is read before it is applied, by the same rule as the commands of Run.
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

const proposedAt = (page: Element, text: Command) =>
  readableAt(
    page.querySelector(`[data-proposed="${CSS.escape(text.stepId)}"] :is(code, [data-text])`),
    text,
  );

/** Whether all was read before this press. "tooLow" is a window in which nobody can read it. */
export type WasRead = "read" | "unread" | "tooLow";

/**
 * Knows which of these texts stood in clear sight long enough. It gives a function that says whether
 * all of them did before this press, and else leads to the first one that did not.
 */
export function useReadFirst(texts: readonly Command[]): () => WasRead {
  // What lies over a text can stand anywhere on the page.
  const page = useRef<HTMLElement>(document.body);
  const [seen, setSeen] = useState<Seen>(new Map());
  // Two looks can come before the page is drawn again, and the second goes on from the first.
  const last = useRef({ seen, clock: { time: 0, lookedAt: 0 } });
  const look = (element: Element) => {
    const { seen: before, clock } = last.current;
    const found = sightsOf(element, unreadOf(texts, before), proposedAt);
    const next = lookAt(clock, found.at);
    const now = withSight(before, found.sight, next.time);
    last.current = { seen: now, clock: next };
    setSeen(now);
    return { now, ...found };
  };
  useLooks(page, unreadOf(texts, seen).length > 0, (element) => {
    const { now, isCovered } = look(element);
    return isCovered || isBeingRead(now);
  });
  return () => {
    const { now, isTooLow } = look(page.current);
    const [first] = unreadOf(texts, now);
    if (!first) return "read";
    const place = proposedAt(page.current, first);
    if (place) {
      // At the top, so that as much as fits of what comes after it is in sight with it.
      place.scrollIntoView({ block: "start", behavior: "instant" });
      goTo(place, page.current, null, first, now);
    }
    return isTooLow ? "tooLow" : "unread";
  };
}
