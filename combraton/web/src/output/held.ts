// The lines of a command that stand still while a person reads further up in them.
import type { LastLines } from "@combraton/drawing/views";
import { type RefObject, useLayoutEffect, useRef, useState } from "react";

/** What a person holds, in one round of one step. */
export interface Holding {
  /** `null` while the newest line is followed. */
  readonly lines: LastLines | null;
  /** The keyboard was in the lines when the person went back to the end. */
  readonly hadKeyboard: boolean;
  readonly hold: (lines: LastLines) => void;
  readonly letGo: (hadKeyboard: boolean) => void;
}

/** Keeps it for as long as the page shows the output with this `key`. */
export function useHolding(key: string): Holding {
  const none = { key, lines: null, hadKeyboard: false };
  const [last, setLast] = useState<{ key: string } & Pick<Holding, "lines" | "hadKeyboard">>(none);
  const { lines, hadKeyboard } = last.key === key ? last : none;
  return {
    lines,
    hadKeyboard,
    hold: (now) => setLast({ key, lines: now, hadKeyboard: false }),
    letGo: (had) => setLast({ key, lines: null, hadKeyboard: had }),
  };
}

/** The box of the lines: at its end while they are followed, and still while the person holds them. */
export function useHoldingBox({ lines, hold, letGo }: Holding, now: LastLines) {
  const box: RefObject<HTMLDivElement | null> = useRef(null);
  // After each render, because a line, the first one after a pause and a smaller box all move the end.
  useLayoutEffect(() => {
    if (lines === null && box.current) box.current.scrollTop = box.current.scrollHeight;
  });
  const follow = () => letGo(document.activeElement === box.current);
  const onScroll = () => {
    if (!box.current) return;
    const { scrollHeight, scrollTop, clientHeight } = box.current;
    const isAtEnd = scrollHeight - scrollTop - clientHeight < 8;
    if (lines === null && !isAtEnd) hold({ text: now.text, isCut: now.isCut });
    else if (lines !== null && isAtEnd) follow();
  };
  const followAgain = () => {
    box.current?.focus({ preventScroll: true });
    follow();
  };
  return { box, onScroll, followAgain };
}
