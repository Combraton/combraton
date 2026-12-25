import { type ReactNode, useLayoutEffect, useRef, useState } from "react";

const nothing = { above: false, below: false };

/**
 * A place that scrolls when it is too full. Where it goes on, its edge is soft, so that one sees that
 * there is more. `className` is for the place itself, `inner` for what holds the children.
 */
export function SoftScroll({
  className = "",
  inner,
  ground = "card",
  children,
}: {
  readonly className?: string;
  /** Gives the greatest height too. */
  readonly inner: string;
  /** What lies behind the children, and what the edge fades into. */
  readonly ground?: "card" | "ground";
  readonly children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(nothing);
  // After every change, because the children are other ones then. Their own changes change a size.
  useLayoutEffect(() => {
    const place = box.current;
    if (!place) return undefined;
    const measure = () => {
      const { scrollTop, clientHeight, scrollHeight } = place;
      const [above, below] = [scrollTop > 1, scrollTop + clientHeight < scrollHeight - 1];
      setMore((now) => (now.above === above && now.below === below ? now : { above, below }));
    };
    const sizes = new ResizeObserver(measure);
    for (const one of [place, ...place.children]) sizes.observe(one);
    place.addEventListener("scroll", measure, { passive: true });
    return () => {
      sizes.disconnect();
      place.removeEventListener("scroll", measure);
    };
  });
  const from = ground === "card" ? "from-card" : "from-ground";
  return (
    <div className={`relative ${className}`}>
      {/* What is placed inside, such as words for a screen reader only, scrolls with the rest. */}
      <div ref={box} className={`relative overflow-auto ${clearOfEdges} ${inner}`}>
        {children}
      </div>
      {more.above ? (
        <div data-more="above" className={`${edge} top-0 bg-linear-to-b ${from}`} />
      ) : null}
      {more.below ? (
        <div data-more="below" className={`${edge} bottom-0 bg-linear-to-t ${from}`} />
      ) : null}
    </div>
  );
}

// In a low place the edge is lower, so that a line or two stand clear between both.
const edge = "pointer-events-none! absolute inset-x-0 z-1 h-[min(1.75rem,12%)] to-transparent";
// What comes into sight by itself, such as the button that has the keyboard, stops before the edge.
const clearOfEdges = "[scroll-padding-block:min(1.75rem,12%)]";
