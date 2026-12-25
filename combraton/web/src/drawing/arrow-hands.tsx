import { type KeyboardEvent, useState } from "react";

import { Button } from "../parts/button.tsx";
import type { Edge } from "./geometry.ts";
import type { Layout } from "./places.ts";
import type { NewArrow } from "./use-dragging.ts";

const keyOf = ({ from, to }: Edge) => `${from} ${to}`;

/**
 * What can be taken hold of on the arrows: a wide invisible line on each. A click on it, or Enter,
 * shows "Remove" there. It lies under the cards, but comes after them for the keyboard.
 */
export function ArrowHands({
  layout,
  nameOf,
  reachable,
  onRemove,
}: {
  readonly layout: Layout;
  readonly nameOf: (stepId: string) => string;
  /** The card that Tab reaches. Tab then goes on to the arrows that arrive at it. */
  readonly reachable: string | undefined;
  readonly onRemove: (edge: Edge) => void;
}) {
  const [chosen, setChosen] = useState<string | null>(null);
  const open = layout.arrows.find((edge) => keyOf(edge) === chosen);
  return (
    <>
      <svg
        className="pointer-events-none absolute inset-0 -z-1 size-full overflow-visible"
        fill="none"
      >
        {layout.arrows.map((edge) => (
          <ArrowHand
            key={keyOf(edge)}
            edge={edge}
            label={`Arrow from ${nameOf(edge.from)} to ${nameOf(edge.to)}`}
            tabbable={edge.to === reachable}
            open={chosen === keyOf(edge)}
            onOpen={() => setChosen(keyOf(edge))}
            onRemove={() => onRemove(edge)}
          />
        ))}
      </svg>
      {open ? (
        <RemoveArrow
          key={keyOf(open)}
          edge={open}
          label={`Remove the arrow from ${nameOf(open.from)} to ${nameOf(open.to)}`}
          at={open.words}
          onRemove={() => onRemove(open)}
          onClose={() => setChosen(null)}
        />
      ) : null}
    </>
  );
}

const keysOf = (onOpen: () => void, onRemove: () => void) => (event: KeyboardEvent) => {
  if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
  const [opens, removes] = [
    ["Enter", " "].includes(event.key),
    ["Delete", "Backspace"].includes(event.key),
  ];
  if (!opens && !removes) return;
  event.preventDefault();
  // A key that is held down opens "Remove" and does not press it too.
  if (event.repeat) return;
  if (opens) onOpen();
  else onRemove();
};

function ArrowHand({
  edge,
  label,
  tabbable,
  open,
  onOpen,
  onRemove,
}: {
  readonly edge: Layout["arrows"][number];
  readonly label: string;
  readonly tabbable: boolean;
  readonly open: boolean;
  readonly onOpen: () => void;
  readonly onRemove: () => void;
}) {
  return (
    <g
      role="button"
      data-arrow={keyOf(edge)}
      tabIndex={tabbable ? 0 : -1}
      aria-label={label}
      aria-expanded={open}
      onClick={onOpen}
      onKeyDown={keysOf(onOpen, onRemove)}
      className="group/arrow cursor-pointer outline-none"
    >
      <path
        d={edge.path}
        stroke="transparent"
        className="[pointer-events:stroke] [stroke-width:var(--hit)]"
      />
      <path
        d={edge.path}
        strokeWidth="8"
        strokeLinecap="round"
        className="stroke-transparent group-hover/arrow:stroke-primary/35 group-focus-visible/arrow:stroke-primary/60 group-aria-expanded/arrow:stroke-primary/60"
      />
    </g>
  );
}

function RemoveArrow({
  edge,
  label,
  at,
  onRemove,
  onClose,
}: {
  readonly edge: Edge;
  readonly label: string;
  readonly at: { readonly x: number; readonly y: number };
  readonly onRemove: () => void;
  readonly onClose: () => void;
}) {
  const [focus] = useState(
    () => (button: HTMLButtonElement | null) => button?.focus({ preventScroll: true }),
  );
  const back = () =>
    document.querySelector<SVGElement>(`[data-arrow="${CSS.escape(keyOf(edge))}"]`)?.focus();
  return (
    // The arrow does not show through the button.
    <span
      style={{ left: at.x, top: at.y }}
      className="absolute z-20 flex -translate-1/2 rounded-(--control-radius) bg-card shadow-raised"
    >
      <Button
        ref={focus}
        size="small"
        look="danger"
        aria-label={label}
        onClick={onRemove}
        onBlur={onClose}
        onKeyDown={(event) => {
          if (event.repeat && [" ", "Enter"].includes(event.key)) event.preventDefault();
          if (event.key !== "Escape") return;
          event.preventDefault();
          back();
        }}
      >
        Remove
      </Button>
    </span>
  );
}

/** The arrow that is being dragged out of a card, up to the pointer. */
export function DraggedArrow({
  layout,
  arrow,
}: {
  readonly layout: Layout;
  readonly arrow: NewArrow | null;
}) {
  const from = arrow && layout.cards.get(arrow.from);
  if (!arrow?.to || !from) return null;
  const { origin } = layout;
  const start = `${(from.left + from.right) / 2} ${from.bottom}`;
  return (
    <svg
      aria-hidden
      className="pointer-events-none absolute inset-0 z-20 size-full overflow-visible stroke-primary"
      fill="none"
      strokeWidth="2"
      strokeLinecap="round"
      strokeDasharray="6 5"
    >
      <path d={`M ${start} L ${arrow.to.x + origin.x} ${arrow.to.y + origin.y}`} />
    </svg>
  );
}
