// What nobody checked, line by line. It stands wherever a run can be merged.
import type { CallError } from "@combraton/drawing/views";
import { type ReactNode, useRef, useState, useSyncExternalStore } from "react";

import { useOpen } from "../files/kept-open.ts";
import { Button } from "../parts/button.tsx";
import { useKeptResult } from "./kept-result.ts";
import type { OpenPoint } from "./open-points.ts";
import { useIsCut, useSight } from "./sight.ts";

/** Said of a list that was asked for again and did not come. */
export const oldList = "This list may be old.";

// On a low window the first line has to do, so that the result itself keeps some room.
const low = "(max-height: 43rem)";
const hearLow = (listener: () => void) => {
  const query = matchMedia(low);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
};
const isLowNow = () => matchMedia(low).matches;

function Line({ children }: { readonly children: ReactNode }) {
  return (
    <li className="grid shrink-0 grid-cols-[0.75rem_1fr] text-[0.8125rem] leading-4.75">
      <span aria-hidden className="mt-1.75 size-1 bg-warning-foreground" />
      <div className="min-w-0 wrap-anywhere">{children}</div>
    </li>
  );
}

/** One line of what is open, with who says so under it. */
export function Point({ words, source }: OpenPoint) {
  return (
    <Line>
      {words} <span className="block text-muted-foreground">{source}</span>
    </Line>
  );
}

// Only the first lines of it, so that one long note does not push the others out of sight.
function ShortPoint({ words, source, short }: OpenPoint & { readonly short: string }) {
  const text = useRef<HTMLSpanElement>(null);
  const [isOpen, setOpen] = useState(false);
  const isCut = useIsCut(text, isOpen);
  return (
    <Line>
      <span ref={text} className={isOpen ? "block" : short}>
        {words}
      </span>{" "}
      <span className="flex flex-wrap items-center gap-x-2 text-muted-foreground">
        <span className="min-w-0">{source}</span>
        {isCut ? (
          <Button size="small" aria-expanded={isOpen} onClick={() => setOpen(!isOpen)}>
            {isOpen ? "Show less" : "Read all"}
          </Button>
        ) : null}
      </span>
    </Line>
  );
}

// A row that is higher than a third of its page no longer stays at the lower edge (`keepClear`). This
// leaves room for its other lines and for two rows of buttons, as wide letters make them.
const lowList = "@2xl/page:max-h-[clamp(2.5rem,33.3dvh_-_11.5rem,7rem)]";

// A long list scrolls by itself, so that the buttons under it stay in sight. `left` are the lines that
// are not in it. What stands under it keeps its place while it scrolls, or its end would move.
function Points({
  points,
  left,
  isUnderPage,
}: {
  readonly points: readonly OpenPoint[];
  readonly left: number;
  readonly isUnderPage: boolean;
}) {
  const box = useRef<HTMLUListElement>(null);
  const { canScroll, below } = useSight(box, points.length);
  const more = left + below;
  return (
    <>
      <ul
        ref={box}
        aria-label="Not checked"
        tabIndex={canScroll ? 0 : undefined}
        className={`flex min-h-10 flex-col gap-1 overflow-auto rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring ${isUnderPage ? lowList : ""}`}
      >
        {points.map((point, at) => (
          // An agent can write the same line twice.
          // oxlint-disable-next-line react/no-array-index-key -- the lines never change their order
          <ShortPoint key={at} {...point} short={isUnderPage ? "line-clamp-2" : "line-clamp-3"} />
        ))}
      </ul>
      {left > 0 || canScroll ? (
        <p className="min-h-5 shrink-0 ps-3 text-[0.8125rem]">
          {more > 0 ? `And ${more} more.` : null}
        </p>
      ) : null}
    </>
  );
}

function Top({
  title,
  isOpen,
  onTurn,
}: {
  readonly title: string;
  readonly isOpen: boolean;
  /** `null` when no line was left out. */
  readonly onTurn: (() => void) | null;
}) {
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1">
      <h3 className="flex-1 text-[0.8125rem] font-semibold">{title}</h3>
      {onTurn ? (
        <Button size="small" aria-expanded={isOpen} onClick={onTurn}>
          {isOpen ? "Show fewer" : "Read them"}
        </Button>
      ) : (
        <span className="text-xs text-muted-foreground">Only what was written down</span>
      )}
    </div>
  );
}

/** Says it, with the way to ask once more. */
export function OldList({ onAgain }: { readonly onAgain: () => void }) {
  return (
    <p role="status" className="flex shrink-0 flex-wrap items-center gap-x-2 text-[0.8125rem]">
      <span className="text-warning-foreground">{oldList}</span>
      <Button size="small" onClick={onAgain}>
        Try again
      </Button>
    </p>
  );
}

// "the new path" stands behind it where the work has two, side by side.
function titleOf(count: number, canMerge: boolean, path: string | null): string {
  const where = path === null ? "" : ` on ${path}`;
  if (count > 1) return `${count} things were not checked${where}`;
  return canMerge && path === null ? "Not checked, before you merge" : `Not checked${where}`;
}

interface NotCheckedProps {
  readonly runId: string;
  readonly points: readonly OpenPoint[];
  /** Why the page could not ask for them again. */
  readonly problem: CallError | null;
  readonly canMerge: boolean;
  /** In the row at the lower edge of a page, which has less room than the foot of the Result. */
  readonly isUnderPage?: boolean;
  /** "the new path", where the work has two. */
  readonly path?: string | null;
}

/** The first lines, and the rest on a click. `canMerge` says that the person can merge beside it. */
export function NotChecked(props: NotCheckedProps) {
  const { runId, points, problem, canMerge, isUnderPage = false, path = null } = props;
  const { open, result } = useKeptResult(runId);
  const isOpen = useOpen(open).has("notChecked");
  const usual = isUnderPage ? 2 : 3;
  const first = useSyncExternalStore(hearLow, isLowNow, () => false) ? 1 : usual;
  const seen = isOpen ? points : points.slice(0, first);
  return (
    <section
      data-result="notChecked"
      tabIndex={-1}
      aria-label="Not checked"
      className="flex min-h-0 flex-col gap-1 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Top
        title={titleOf(points.length, canMerge, path)}
        isOpen={isOpen}
        onTurn={points.length > first ? () => open.turn("notChecked") : null}
      />
      {problem ? <OldList onAgain={result.again} /> : null}
      {points.length === 0 ? (
        <p className="text-[0.8125rem] text-muted-foreground">
          Nothing is written down here. That does not mean that everything was checked.
        </p>
      ) : (
        <Points points={seen} left={points.length - seen.length} isUnderPage={isUnderPage} />
      )}
    </section>
  );
}
