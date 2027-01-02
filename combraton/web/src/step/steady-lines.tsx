// The lines that a step changed, while its agent writes on and somebody reads them or comments on them.
import type { StepDetails } from "@combraton/drawing/views";
import { type ReactNode, type RefObject, useLayoutEffect, useRef, useState } from "react";

import { breakButtons, Button } from "../parts/button.tsx";
import type { AnsweredDetails } from "./details.tsx";

type Files = StepDetails["changedFiles"];

const isSame = (one: Files, other: Files) =>
  one.length === other.length &&
  one.every(({ path, patch, content }, at) => {
    const now = other[at];
    return now?.path === path && now.patch === patch && now.content === content;
  });

// Somebody has the keyboard or the pointer in it, has begun a comment, or has scrolled.
const isBusyIn = (box: HTMLElement) =>
  box.matches(":hover") ||
  box.contains(document.activeElement) ||
  box.querySelector("textarea") !== null ||
  (box.parentElement?.scrollTop ?? 0) > 0 ||
  [...box.querySelectorAll("*")].some(({ scrollTop }) => scrollTop > 0);

/**
 * The files to show for `round`. While somebody is busy in `box`, newer lines of the same round wait
 * until they ask for them. The first lines of a round never wait.
 */
export function useSteadyLines({ last, problem }: AnsweredDetails, round: number) {
  const box = useRef<HTMLDivElement>(null);
  const [kept, setKept] = useState(last);
  const isKept =
    kept !== null && last !== null && kept.round === last.round && kept.changedFiles.length > 0;
  useLayoutEffect(() => {
    if (!isKept || !box.current || !isBusyIn(box.current)) setKept(last);
  }, [last, isKept]);
  const shown = isKept ? kept : last;
  // Under a problem, lines of an earlier round would look like those of now.
  const files = shown === null || (problem && shown.round !== round) ? null : shown.changedFiles;
  const isOld = files !== null && last !== null && !isSame(files, last.changedFiles);
  const showNewest = () => {
    setKept(last);
    // The button goes away, and the keyboard would be lost with it.
    box.current?.focus({ preventScroll: true });
  };
  return { box, files, isOld, showNewest };
}

/** Around such lines. The button lies over them, so that it moves nothing when it comes. */
export function SteadyBox({
  box,
  isOld,
  onNewest,
  children,
}: {
  readonly box: RefObject<HTMLDivElement | null>;
  readonly isOld: boolean;
  readonly onNewest: () => void;
  readonly children: ReactNode;
}) {
  return (
    <div ref={box} tabIndex={-1} className="flex flex-1 flex-col gap-3 outline-none">
      {children}
      <div className="sticky bottom-3 z-20 -mt-3 flex h-0 items-end justify-center">
        <p role="status" className="sr-only">
          {isOld ? "The files have changed since." : null}
        </p>
        {isOld ? (
          // The button lets through what lies under it in the dark.
          <span className={`max-w-full rounded-lg bg-popover shadow-card ${breakButtons}`}>
            <Button size="small" onClick={onNewest}>
              The files have changed since. Show them as they are now
            </Button>
          </span>
        ) : null}
      </div>
    </div>
  );
}
