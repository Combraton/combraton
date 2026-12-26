// What happens to the page when lines come that were held back: the line that the person reads stays
// where it is, and the keyboard goes on at the first new one. The button may be gone by then.
import type { LegendListRef } from "@legendapp/list/react";
import { useLayoutEffect, useRef } from "react";

import type { LogRow } from "./logRows";

interface Asked {
  readonly held: string;
  /** The lines around the button when it was pressed. */
  readonly before: string | null;
  readonly below: string | null;
  readonly isBelowInSight: boolean;
}

// So many frames the list has to draw a line that has just come.
const mostFrames = 30;

const lineIn = (box: HTMLElement, key: string | null) =>
  key === null
    ? null
    : box.querySelector<HTMLElement>(`[data-timeline-row-id="${CSS.escape(key)}"]`);

function isInSight(box: HTMLElement, line: HTMLElement | null): boolean {
  const [outer, inner] = [box, line].map((one) => one?.getBoundingClientRect());
  return !!outer && !!inner && inner.top < outer.bottom && inner.bottom > outer.top;
}

/**
 * Which line has the keyboard next. They come between the button and the line below it. That line
 * stays when it is in sight, so the new one right above it stands where the button was.
 */
export function firstNewLine(rows: readonly LogRow[], asked: Asked): string | null {
  const at = (key: string | null) => rows.findIndex((row) => row.key === key);
  const from = Math.max(at(asked.held), at(asked.before)) + 1;
  const to = asked.below === null ? rows.length : at(asked.below);
  const row = from < to ? rows[asked.isBelowInSight ? to - 1 : from] : undefined;
  return row?.key ?? null;
}

// The line below has it for the moment in which the list has not drawn the new one yet.
function moveKeyboard(box: HTMLElement, asked: Asked, key: string | null, onEnd: () => void) {
  const active = document.activeElement;
  const isTheirs = active === document.body || lineIn(box, asked.held)?.contains(active) === true;
  const near = lineIn(box, asked.below) ?? lineIn(box, asked.before);
  if (isTheirs) near?.focus({ preventScroll: true });
  const go = (frames: number) => {
    const line = lineIn(box, key);
    if (isTheirs && document.activeElement === near) line?.focus({ preventScroll: true });
    if (line === null && key !== null && frames > 0) requestAnimationFrame(() => go(frames - 1));
    else onEnd();
  };
  go(mostFrames);
}

/** `onLoad` is told of the button that was pressed, and `isFixed` says which lines may hold the page still. */
export function useNewLines(list: { current: LegendListRef | null }, rows: readonly LogRow[]) {
  const asked = useRef<Asked | null>(null);
  const boxOf = () => list.current?.getScrollableNode() as HTMLElement | undefined;
  // oxlint-disable-next-line combraton/no-unreasoned-state-sync -- moves the keyboard before the app sees that the button is gone
  useLayoutEffect(() => {
    const now = asked.current;
    const box = list.current?.getScrollableNode() as HTMLElement | undefined;
    if (now === null || box === undefined) return;
    const key = firstNewLine(rows, now);
    const isButtonGone = !rows.some((row) => row.key === now.held);
    if (key === null && !isButtonGone) return;
    moveKeyboard(box, now, key, () => {
      if (asked.current === now) asked.current = null;
    });
  }, [list, rows]);
  const onLoad = (held: string) => {
    const at = rows.findIndex((row) => row.key === held);
    const [before = null, below = null] = [rows[at - 1]?.key, rows[at + 1]?.key];
    const box = boxOf();
    const isBelowInSight = box !== undefined && isInSight(box, lineIn(box, below));
    asked.current = { held, before, below, isBelowInSight };
  };
  const isFixed = (row: LogRow, index: number, data: readonly LogRow[]): boolean => {
    const now = asked.current;
    if (row.kind === "held") return false;
    return !now?.isBelowInSight || index >= data.findIndex(({ key }) => key === now.below);
  };
  return { onLoad, isFixed };
}
