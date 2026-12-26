import type { KeyName } from "@combraton/drawing/keys";
import { CheckIcon, PlusIcon, RefreshCwIcon } from "lucide-react";
import { type ReactNode, type RefObject, useState } from "react";

import type { Added } from "../edit/canvas-edits.ts";
import { useKeyHint } from "../keys/page-keys.tsx";
import { Button } from "../parts/button.tsx";
import type { Point } from "./geometry.ts";
import { usePress } from "./use-press.ts";

/** What the buttons under a drawing ask of it. The drawing knows where its cards are. */
export interface CanvasHand {
  /** Adds after the open card, or in the place that suits it. */
  readonly add: (kind: Added) => void;
  /** Lets a new agent go at a point of the screen. */
  readonly dropAgent: (at: Point) => void;
  /** Shows the card that it would go to. */
  readonly aimAt: (at: Point | null) => void;
}

const buttons: readonly (readonly [Added, string, string, KeyName, ReactNode])[] = [
  [
    "agent",
    "Agent",
    "Click, or drag it onto the drawing",
    "drawing.addAgent",
    <PlusIcon key="a" aria-hidden />,
  ],
  [
    "review",
    "Review loop",
    "Another agent reviews the work, and sends it back while it finds problems",
    "drawing.addReviewLoop",
    <RefreshCwIcon key="l" aria-hidden />,
  ],
  [
    "check",
    "Check",
    "A command that must pass",
    "drawing.addCheck",
    <CheckIcon key="k" aria-hidden />,
  ],
];

// What is dragged, under the pointer: as large as its card will be about.
function Dragged({ at }: { readonly at: Point }) {
  return (
    <span
      aria-hidden
      style={{ left: at.x, top: at.y }}
      className="pointer-events-none fixed z-50 flex h-16 w-56 -translate-1/2 items-center justify-center gap-2 rounded-[14px] border-[1.5px] border-dashed border-primary bg-card/85 text-sm font-bold shadow-raised"
    >
      <PlusIcon aria-hidden className="size-4" />
      New step
    </span>
  );
}

/**
 * Adds an agent, a review loop or a check to a drawing. A click adds after the open card. The agent
 * can also be dragged: onto a card, or to an empty place.
 */
export function Tools({ hand }: { readonly hand: RefObject<CanvasHand | null> }) {
  const hint = useKeyHint();
  const [at, setAt] = useState<Point | null>(null);
  const press = usePress<"agent">({
    find: ({ target }) => ((target as Element).closest("[data-tool='agent']") ? "agent" : null),
    onMove: (_what, way) => {
      setAt(way.at);
      hand.current?.aimAt(way.at);
    },
    onDrop: (_what, way) => {
      setAt(null);
      hand.current?.aimAt(null);
      hand.current?.dropAgent(way.at);
    },
    onCancel: () => {
      setAt(null);
      hand.current?.aimAt(null);
    },
  });
  return (
    <div
      role="toolbar"
      aria-label="Add to the drawing"
      className="flex flex-wrap gap-1.5"
      {...press}
    >
      {buttons.map(([kind, words, title, name, icon]) => (
        <Button
          key={kind}
          data-tool={kind}
          aria-label={kind === "agent" ? "Add an agent" : `Add a ${words.toLowerCase()}`}
          title={`${title}${hint(name)}`}
          className={`@max-lg:px-2.5 ${kind === "agent" ? "touch-none" : ""}`}
          // The second click of a double click is no second step.
          onClick={(event) => event.detail < 2 && hand.current?.add(kind)}
        >
          {icon}
          <span className="@max-lg:sr-only">{words}</span>
        </Button>
      ))}
      {at ? <Dragged at={at} /> : null}
    </div>
  );
}
