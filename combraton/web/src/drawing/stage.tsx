import { type ReactNode, type Ref, type RefObject, useLayoutEffect, useRef, useState } from "react";

import { LinePlace } from "./large-places.tsx";

/** How much of the ground is covered at the top, at the bottom and at the left, in pixels. */
export interface Covered {
  readonly top: number;
  readonly bottom: number;
  readonly left: number;
  /** A column at the right that stays free, in a drawing that would lie under the zoom buttons. */
  readonly right?: number;
  /** Where only a corner at the left is covered down to `top`: how wide it is, and `top` beside it. */
  readonly corner?: { readonly right: number; readonly top: number } | null | undefined;
  /** How much of `top` is the line over a drawing that is larger than its place. */
  readonly line?: number;
}

/** The dots of the ground. They move with what stands on it. */
export const groundDots =
  "bg-[radial-gradient(var(--color-ground-dot)_1px,transparent_1.2px)] bg-size-[24px_24px]";

const nothing: Covered = { top: 0, bottom: 0, left: 0 };

// What stands beside a column at the left of the top. When all of it scrolls, it is one block.
function cornerOf(above: HTMLElement): Covered["corner"] {
  const column = above.querySelector<HTMLElement>("[data-corner]");
  const [box, rest] = [column?.parentElement, column?.nextElementSibling];
  if (!column || !box || !rest || box.scrollHeight > box.clientHeight + 1) return null;
  const { left, top } = above.getBoundingClientRect();
  return {
    right: Math.ceil(column.getBoundingClientRect().right - left),
    top: Math.ceil(rest.getBoundingClientRect().bottom - top) + 8,
  };
}

const isSame = (one: Covered, other: Covered) =>
  one.top === other.top &&
  one.bottom === other.bottom &&
  one.left === other.left &&
  one.line === other.line &&
  one.corner?.right === other.corner?.right &&
  one.corner?.top === other.corner?.top;

// Measured, because the strip grows with what it has to say.
function useCovered(
  top: RefObject<HTMLElement | null>,
  bottom: RefObject<HTMLElement | null>,
  beside: RefObject<HTMLElement | null>,
): Covered {
  const [covered, setCovered] = useState(nothing);
  useLayoutEffect(() => {
    const [above, below, list] = [top.current, bottom.current, beside.current];
    if (!above || !below || !list) return undefined;
    const measure = () => {
      const left = list.offsetWidth === 0 ? 0 : list.offsetLeft + list.offsetWidth;
      const corner = cornerOf(above);
      const line = above.querySelector<HTMLElement>("[data-large-line]")?.offsetHeight ?? 0;
      const next = { top: above.offsetHeight, bottom: below.offsetHeight, left, corner, line };
      setCovered((now) => (isSame(now, next) ? now : next));
    };
    const sizes = new ResizeObserver(measure);
    sizes.observe(above);
    const besideCorner = above.querySelector("[data-corner]")?.nextElementSibling;
    if (besideCorner) sizes.observe(besideCorner);
    sizes.observe(below);
    sizes.observe(list);
    return () => sizes.disconnect();
  }, [top, bottom, beside]);
  return covered;
}

/**
 * The place of a drawing: the ground fills it, a strip lies over it at the top, a bar at the bottom
 * and a list at the left. The ground is told how much of it they cover, so that no card hides there.
 */
export function Stage({
  place,
  top,
  bottom,
  beside = null,
  children,
}: {
  /** The whole place, for who must know how wide it is. */
  readonly place?: Ref<HTMLDivElement> | undefined;
  readonly top: ReactNode;
  readonly bottom: ReactNode;
  readonly beside?: ReactNode;
  readonly children: (covered: Covered) => ReactNode;
}) {
  const above = useRef<HTMLDivElement>(null);
  const below = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const covered = useCovered(above, below, list);
  return (
    <div
      ref={place}
      className="@container relative isolate min-h-0 flex-1 overflow-hidden bg-ground"
    >
      <div
        ref={above}
        className="pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-col gap-1.5 px-3 pt-2.5 *:pointer-events-auto"
      >
        <LinePlace />
        {top}
      </div>
      <div
        ref={list}
        style={{ top: covered.top + 10, bottom: covered.bottom + 16 }}
        className="pointer-events-none absolute left-4 z-10 flex w-[clamp(196px,calc(50%-400px),290px)] flex-col *:pointer-events-auto empty:hidden"
      >
        {beside}
      </div>
      {children(covered)}
      <div
        ref={below}
        className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex flex-col items-center px-3 pb-3.5 *:pointer-events-auto"
      >
        {bottom}
      </div>
    </div>
  );
}
