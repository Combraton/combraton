// What a proposal would do is read before it is applied, by the same rule as the commands of Run.
import { useLayoutEffect, useRef, useState } from "react";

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

// In the box of this press. Another box can have the same steps in it.
const placeIn = (name: string) => (page: Element, text: Command) =>
  readableAt(
    page.querySelector(
      `[data-press="${CSS.escape(name)}"] [data-proposed="${CSS.escape(text.stepId)}"] :is(code, [data-text])`,
    ),
    text,
  );

/** Whether all was read before this press. "tooLow" is a window in which nobody can read it. */
export type WasRead = "read" | "unread" | "tooLow";

/** How much of a proposal was read. */
export interface ReadFirst {
  /** All of it stood in clear sight long enough. */
  readonly isRead: boolean;
  /** Says whether all was read before this press, and else leads to the first text that was not. */
  readonly ask: () => WasRead;
}

const none: Seen = new Map();
const nothingOf = (name: string) => ({ name, seen: none, clock: { time: 0, lookedAt: 0 } });

/**
 * Knows which of these texts stood in clear sight long enough, as long as they are texts of the same
 * `name`. With another name reading begins from zero: what was read of the old one says nothing about it.
 */
export function useReadFirst(texts: readonly Command[], name: string): ReadFirst {
  const proposedAt = placeIn(name);
  // What lies over a text can stand anywhere on the page.
  const page = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    page.current = document.body;
  }, []);
  const [kept, setKept] = useState({ name, seen: none });
  const seen = kept.name === name ? kept.seen : none;
  // Two looks can come before the page is drawn again, and the second goes on from the first.
  const last = useRef(nothingOf(name));
  const look = (element: Element) => {
    const { seen: before, clock } = last.current.name === name ? last.current : nothingOf(name);
    const found = sightsOf(element, unreadOf(texts, before), proposedAt);
    const next = lookAt(clock, found.at);
    const now = withSight(before, found.sight, next.time);
    last.current = { name, seen: now, clock: next };
    setKept((was) => (was.name === name && was.seen === now ? was : { name, seen: now }));
    return { now, ...found };
  };
  const isRead = unreadOf(texts, seen).length === 0;
  useLooks(page, !isRead, (element) => {
    const { now, isCovered } = look(element);
    return isCovered || isBeingRead(now);
  });
  const ask = () => {
    const element = page.current;
    if (element === null) return "unread";
    const { now, isTooLow } = look(element);
    const [first] = unreadOf(texts, now);
    if (!first) return "read";
    const place = proposedAt(element, first);
    if (place) {
      // At the top, so that as much as fits of what comes after it is in sight with it.
      place.scrollIntoView({ block: "start", behavior: "instant" });
      goTo(place, element, null, first, now);
    }
    return isTooLow ? "tooLow" : "unread";
  };
  return { isRead, ask };
}
