// What a press would do is read before it counts, by the same rule as the commands of Run: every line
// stood in clear sight for a second, in one go. "Apply" and the yes to a schedule both ask here.
import { useLayoutEffect, useRef, useState } from "react";

import { scrollIntoSight } from "../parts/into-sight.ts";
import {
  type Command,
  isBeingRead,
  lookAt,
  type Seen,
  unreadOf,
  withSight,
} from "./read-commands.ts";
import { useLooks } from "./use-looks.ts";
import { goTo, sightsOf } from "./use-to-read.ts";

/** Whether all was read before this press. "tooLow" is a window in which nobody can read it. */
export type WasRead = "read" | "unread" | "tooLow";

/** How much of some texts was read. */
export interface ReadFirst {
  /** All of it stood in clear sight long enough, so the next press counts. */
  readonly isRead: boolean;
  /** The window is too low for one line of it, at this moment. */
  readonly isTooLow: boolean;
  /** Says whether all was read before this press, and else leads to the first text that was not. */
  readonly ask: () => WasRead;
}

/** Where the texts of one press stand on the page. */
export interface ReadWhere {
  /**
   * What the texts belong to. With another name reading begins from zero: what was read of the old one
   * says nothing about it.
   */
  readonly name: string;
  /** Where a text can be read now, if it stands there whole: see `readableAt`. */
  readonly placeOf: (page: Element, text: Command) => HTMLElement | null;
  /** Whether `ask` brings a text to the top, so that much of what comes after it is in sight with it. */
  readonly toTop?: boolean;
}

const none: Seen = new Map();
const nothingOf = (name: string) => ({ name, seen: none, clock: { time: 0, lookedAt: 0 } });

/** Knows which of these texts stood in clear sight long enough. A changed text is a new one. */
export function useReadFirst(
  texts: readonly Command[],
  { name, placeOf, toTop = false }: ReadWhere,
): ReadFirst {
  // What lies over a text can stand anywhere on the page.
  const page = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    page.current = document.body;
  }, []);
  const [isTooLow, setTooLow] = useState(false);
  const [kept, setKept] = useState({ name, seen: none });
  const seen = kept.name === name ? kept.seen : none;
  // Two looks can come before the page is drawn again, and the second goes on from the first.
  const last = useRef(nothingOf(name));
  const look = (element: Element) => {
    const { seen: before, clock } = last.current.name === name ? last.current : nothingOf(name);
    const found = sightsOf(element, unreadOf(texts, before), placeOf);
    const next = lookAt(clock, found.at);
    const now = withSight(before, found.sight, next.time);
    last.current = { name, seen: now, clock: next };
    setKept((was) => (was.name === name && was.seen === now ? was : { name, seen: now }));
    setTooLow(found.isTooLow);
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
    const { now, isTooLow: cannotBeRead } = look(element);
    const [first] = unreadOf(texts, now);
    if (!first) return "read";
    const place = placeOf(element, first);
    if (place) {
      if (toTop) scrollIntoSight(place, { block: "start" });
      goTo(place, element, null, first, now);
    }
    return cannotBeRead ? "tooLow" : "unread";
  };
  return { isRead, isTooLow, ask };
}
