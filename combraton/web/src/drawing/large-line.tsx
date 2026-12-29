// Over a drawing that is larger than its place: which steps are in sight, who is at work, and the ways
// to the rest.
import { ArrowDownIcon, ArrowLeftIcon, ArrowRightIcon, ArrowUpIcon } from "lucide-react";
import { Fragment, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";

import { Button } from "../parts/button.tsx";
import { useLost } from "../parts/lost.ts";
import { useKeyboardKept } from "../parts/use-keyboard-kept.ts";
import { WholeName } from "../parts/whole-name.tsx";
import type { CardModel } from "./cards.ts";
import { boxOfMost, inSight, seenWords, type Way } from "./in-sight.ts";
import { useLargePlaces } from "./large-places.tsx";
import type { Layout } from "./places.ts";
import type { Covered } from "./stage.tsx";
import { useSeenPart } from "./use-seen-part.ts";
import type { useView } from "./use-view.ts";
import { freeGround, readable } from "./view.ts";

/** A card, as the line over a large drawing and its small map know it. */
export type LargeCard = Pick<CardModel, "step" | "state">;

/** What a large drawing says of itself is made from. */
export interface LargeProps {
  readonly ground: RefObject<HTMLElement | null>;
  readonly layout: Layout;
  readonly seen: ReturnType<typeof useView>;
  readonly covered: Covered;
  readonly cards: readonly LargeCard[];
}

const ways: readonly (readonly [Way, string, ReactNode])[] = [
  ["left", "at the left", <ArrowLeftIcon key="l" aria-hidden />],
  ["right", "at the right", <ArrowRightIcon key="r" aria-hidden />],
  ["above", "above", <ArrowUpIcon key="a" aria-hidden />],
  ["below", "below", <ArrowDownIcon key="b" aria-hidden />],
];

// More names than these have no room, and the bar under the drawing has them all.
const mostNames = 3;

function AtWork({
  working,
  onShow,
}: {
  readonly working: readonly LargeCard[];
  readonly onShow: (ids: readonly string[]) => void;
}) {
  if (working.length === 0) return null;
  const more = working.length - mostNames;
  return (
    <p className="flex min-w-0 flex-[1_1_0] items-baseline gap-x-1.5 whitespace-nowrap text-muted-foreground @max-3xl:hidden">
      At work:
      {working.slice(0, mostNames).map(({ step: { id, name } }, at, { length }) => (
        <Fragment key={id}>
          {at === 0 ? null : <span>{more <= 0 && at === length - 1 ? "and" : "·"}</span>}
          <WholeName name={name}>
            <button
              type="button"
              onClick={() => onShow([id])}
              className="min-w-0 cursor-pointer truncate rounded-sm font-semibold underline decoration-line-strong underline-offset-3 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            >
              {name}
            </button>
          </WholeName>
        </Fragment>
      ))}
      {more > 0 ? <span>and {more} more</span> : null}
    </p>
  );
}

// How many steps are out of sight on each side. A press leads to the next one there.
function ToHidden({
  hidden,
  onShow,
}: {
  readonly hidden: ReturnType<typeof inSight>["hidden"];
  readonly onShow: (ids: readonly string[]) => void;
}) {
  return (
    <div className="ms-auto flex flex-wrap gap-2 empty:hidden">
      {ways.map(([way, words, icon]) =>
        hidden[way].length === 0 ? null : (
          <Button key={way} size="small" onClick={() => onShow(hidden[way].slice(0, 1))}>
            {icon}
            <span>
              {hidden[way].length}
              {/* In a narrow line the arrow says it. */}
              <span className="@max-md:sr-only"> {words}</span>
            </span>
          </Button>
        ),
      )}
    </div>
  );
}

/** The line, and in the bar the button that brings who is at work into sight. */
export function LargeLine({ ground, layout, seen, covered, cards }: LargeProps) {
  const places = useLargePlaces();
  const kept = useKeyboardKept<HTMLDivElement>();
  const isLost = useLost() !== null;
  const now = inSight(layout, useSeenPart(ground, seen, covered));
  // While the page hears nothing, nobody knows who still works.
  const working = isLost ? [] : cards.filter(({ state }) => state?.tone === "working");
  const show = (ids: readonly string[]) => {
    const free = freeGround(seen.screen, covered);
    const scale = Math.max(seen.view.scale, readable);
    const room = { width: free.width / scale, height: free.height / scale };
    const box = boxOfMost(layout.cards, ids, room);
    if (box) seen.show(box);
  };
  const line = (
    <div
      {...kept}
      data-covers
      role="group"
      aria-label="What you see of the drawing"
      className={`flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[0.8125rem] outline-none ${places.run ? "" : "min-h-10 border-b bg-background py-1 ps-4.5 pe-3.5"}`}
    >
      <p className="font-semibold text-foreground">{seenWords(now.seen, layout.order.length)}</p>
      <AtWork working={working} onShow={show} />
      <ToHidden hidden={now.hidden} onShow={show} />
    </div>
  );
  const button = (
    <Button onClick={() => show(working.map(({ step }) => step.id))}>Show who is at work</Button>
  );
  const place = places.run ?? places.line;
  return (
    <>
      {place ? createPortal(line, place) : null}
      {places.bar && working.length > 0 ? createPortal(button, places.bar) : null}
    </>
  );
}
