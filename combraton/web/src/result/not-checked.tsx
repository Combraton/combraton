// What nobody checked, line by line. It stands wherever a run can be merged.
import { useSyncExternalStore } from "react";

import { useOpen } from "../files/kept-open.ts";
import { Button } from "../parts/button.tsx";
import { useKeptResult } from "./kept-result.ts";
import type { OpenPoint } from "./open-points.ts";

// On a low window the first line has to do, so that the result itself keeps some room.
const low = "(max-height: 43rem)";
const hearLow = (listener: () => void) => {
  const query = matchMedia(low);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
};
const isLowNow = () => matchMedia(low).matches;

/** One line of what is open, with who says so under it. */
export function Point({ words, source }: OpenPoint) {
  return (
    <li className="grid grid-cols-[0.75rem_1fr] text-[0.8125rem] leading-4.75">
      <span aria-hidden className="mt-1.75 size-1 bg-warning-foreground" />
      <span className="min-w-0 wrap-anywhere">
        {words} <span className="block text-muted-foreground">{source}</span>
      </span>
    </li>
  );
}

// A long list scrolls by itself, so that the buttons under it stay in sight.
function Points({
  points,
  canScroll,
}: {
  readonly points: readonly OpenPoint[];
  readonly canScroll: boolean;
}) {
  return (
    <ul
      aria-label="Not checked"
      tabIndex={canScroll ? 0 : undefined}
      className="flex min-h-9 flex-col gap-1 overflow-auto rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {points.map((point, at) => (
        // An agent can write the same line twice.
        // oxlint-disable-next-line react/no-array-index-key -- the lines never change their order
        <Point key={at} {...point} />
      ))}
    </ul>
  );
}

function Top({
  title,
  isOpen,
  onTurn,
}: {
  readonly title: string;
  readonly isOpen: boolean;
  /** `null` when every line is in sight. */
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

/** The first lines, and the rest on a click. `canMerge` says that the person can merge beside it. */
export function NotChecked({
  runId,
  points,
  canMerge,
  isUnderPage = false,
  path = null,
}: {
  readonly runId: string;
  readonly points: readonly OpenPoint[];
  readonly canMerge: boolean;
  /** In the row at the lower edge of a page, which has less room than the foot of the Result. */
  readonly isUnderPage?: boolean;
  /** "the new path", where the work has two. */
  readonly path?: string | null;
}) {
  const { open } = useKeptResult(runId);
  const isOpen = useOpen(open).has("notChecked");
  const usual = isUnderPage ? 2 : 3;
  const first = useSyncExternalStore(hearLow, isLowNow, () => false) ? 1 : usual;
  const isLong = points.length > first;
  const seen = isOpen ? points : points.slice(0, first);
  const more = points.length - seen.length;
  // Two paths stand side by side, with room for one line each.
  const where = path === null ? "" : ` on ${path}`;
  const title = canMerge && path === null ? "Not checked, before you merge" : `Not checked${where}`;
  return (
    <section
      data-result="notChecked"
      tabIndex={-1}
      aria-label="Not checked"
      // Under a page the row must stay low, or it would no longer stay at the lower edge.
      className={`flex min-h-0 flex-col gap-1 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring ${isOpen && isUnderPage ? "max-h-40" : ""}`}
    >
      <Top
        title={more > 0 ? `${points.length} things were not checked${where}` : title}
        isOpen={isOpen}
        onTurn={isLong ? () => open.turn("notChecked") : null}
      />
      {points.length === 0 ? (
        <p className="text-[0.8125rem] text-muted-foreground">
          Nothing is written down here. That does not mean that everything was checked.
        </p>
      ) : (
        <Points points={seen} canScroll={isOpen && isLong} />
      )}
      {more > 0 ? <p className="shrink-0 ps-3 text-[0.8125rem]">And {more} more.</p> : null}
    </section>
  );
}
