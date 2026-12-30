// What a schedule would run is read before it is switched on, by the same rule and the same code as the
// commands of Run: every line stood in clear sight for a second, in one go.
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

// The entry with the name of a text holds that text once, as a command or as words.
const placeOf = (page: Element, text: Command) =>
  readableAt(
    page.querySelector(`[data-agreed="${CSS.escape(text.stepId)}"] :is(code, [data-words])`),
    text,
  );

/** What is known about the reading of some texts. */
export interface Reading {
  /** All of it was read, so the next press counts. */
  readonly isRead: boolean;
  /** The window is too low for one line. */
  readonly isTooLow: boolean;
  /** Says whether all of it was read before this press. If not, it leads to where the person goes on. */
  readonly askFirst: () => boolean;
}

/** Knows which of these texts were read since the page was opened. A changed text is a new one. */
export function useReading(texts: readonly Command[]): Reading {
  // What lies over a text can stand anywhere on the page.
  const page = useRef<HTMLElement>(document.body);
  const [seen, setSeen] = useState<Seen>(new Map());
  const [isTooLow, setTooLow] = useState(false);
  // Two looks can come before the page is drawn again, and the second goes on from the first.
  const last = useRef({ seen, clock: { time: 0, lookedAt: 0 } });
  const look = (element: Element) => {
    const { seen: before, clock } = last.current;
    const found = sightsOf(element, unreadOf(texts, before), placeOf);
    const next = lookAt(clock, found.at);
    const now = withSight(before, found.sight, next.time);
    last.current = { seen: now, clock: next };
    setSeen(now);
    setTooLow(found.isTooLow);
    return { now, isCovered: found.isCovered };
  };
  const isRead = unreadOf(texts, seen).length === 0;
  useLooks(page, !isRead, (element) => {
    const { now, isCovered } = look(element);
    return isCovered || isBeingRead(now);
  });
  const askFirst = () => {
    const { now } = look(page.current);
    const [first] = unreadOf(texts, now);
    if (!first) return true;
    const place = placeOf(page.current, first);
    if (place) goTo(place, page.current, null, first, now);
    return false;
  };
  return { isRead, isTooLow, askFirst };
}
