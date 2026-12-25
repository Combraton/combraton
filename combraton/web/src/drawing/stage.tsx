import { type ReactNode, type RefObject, useLayoutEffect, useRef, useState } from "react";

/** How much of the ground is covered at the top and at the bottom, in pixels. */
export interface Covered {
  readonly top: number;
  readonly bottom: number;
}

/** The dots of the ground. They move with what stands on it. */
export const groundDots =
  "bg-[radial-gradient(var(--color-ground-dot)_1px,transparent_1.2px)] bg-size-[24px_24px]";

const nothing: Covered = { top: 0, bottom: 0 };

// Measured, because the strip grows with what it has to say.
function useCovered(
  top: RefObject<HTMLElement | null>,
  bottom: RefObject<HTMLElement | null>,
): Covered {
  const [covered, setCovered] = useState(nothing);
  useLayoutEffect(() => {
    const [above, below] = [top.current, bottom.current];
    if (!above || !below) return undefined;
    const measure = () => {
      const next = { top: above.offsetHeight, bottom: below.offsetHeight };
      setCovered((now) => (now.top === next.top && now.bottom === next.bottom ? now : next));
    };
    const sizes = new ResizeObserver(measure);
    sizes.observe(above);
    sizes.observe(below);
    return () => sizes.disconnect();
  }, [top, bottom]);
  return covered;
}

/**
 * The place of a drawing: the ground fills it, a strip lies over it at the top, and a bar at the
 * bottom. The ground is told how much of it they cover, so that no card hides under them.
 */
export function Stage({
  top,
  bottom,
  children,
}: {
  readonly top: ReactNode;
  readonly bottom: ReactNode;
  readonly children: (covered: Covered) => ReactNode;
}) {
  const above = useRef<HTMLDivElement>(null);
  const below = useRef<HTMLDivElement>(null);
  const covered = useCovered(above, below);
  return (
    <div className="@container relative isolate min-h-0 flex-1 overflow-hidden bg-ground">
      <div
        ref={above}
        className="pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-col gap-1.5 px-3 pt-2.5 *:pointer-events-auto"
      >
        {top}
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
