import {
  type PointerEvent,
  type RefObject,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import type { Point } from "./geometry.ts";
import type { Covered } from "./stage.tsx";
import { fitted, freeGround, readable, type Size, type View, wholeFitted, zoomed } from "./view.ts";

// How large the ground is on the screen, measured anew when a panel opens or the window changes.
function useSize(place: RefObject<HTMLElement | null>): Size {
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const element = place.current;
    if (!element) return undefined;
    const measure = () =>
      setSize((now) => {
        const { clientWidth: width, clientHeight: height } = element;
        return now.width === width && now.height === height ? now : { width, height };
      });
    measure();
    const sizes = new ResizeObserver(measure);
    sizes.observe(element);
    return () => sizes.disconnect();
  }, [place]);
  return size;
}

// So much empty ground lies around a drawing, so that it can be moved out of the way.
const emptyAround = ({ width, height }: Size) => ({
  x: Math.round(width * 0.6),
  y: Math.round(height * 0.6),
});

/**
 * What of the drawing is on the screen. It is fitted by itself until the person moves or zooms it,
 * and again after "Fit". The ground is an ordinary place that scrolls, so that touch, the keyboard
 * and a screen reader reach every card; dragging moves it too.
 */
export function useView(
  ground: RefObject<HTMLElement | null>,
  drawing: Size,
  covered: Covered,
  /** The point to show where the drawing does not fit. */
  follow: Point | null,
) {
  const screen = useSize(ground);
  const free = freeGround(screen, covered);
  // "whole" is what the person asked for with Fit. `null` is how a drawing opens.
  const [chosen, setChosen] = useState<View | "whole" | null>(null);
  const view =
    chosen === null
      ? fitted(drawing, free, readable, follow)
      : chosen === "whole"
        ? wholeFitted(drawing, free)
        : chosen;
  const around = emptyAround(screen);
  // The middle of the free ground, from the corner of the ground.
  const seen = { x: screen.width / 2, y: covered.top + free.height / 2 };
  useLayoutEffect(() => {
    ground.current?.scrollTo({
      left: around.x + view.x * view.scale - seen.x,
      top: around.y + view.y * view.scale - seen.y,
      behavior: "instant",
    });
  }, [ground, around.x, around.y, view.x, view.y, view.scale, seen.x, seen.y]);

  // Where the ground really stands now: the person may have scrolled it since.
  const now = (): View => {
    const { scrollLeft = 0, scrollTop = 0 } = ground.current ?? {};
    return {
      scale: view.scale,
      x: (scrollLeft + seen.x - around.x) / view.scale,
      y: (scrollTop + seen.y - around.y) / view.scale,
    };
  };
  const keep = () => setChosen(now());
  const zoom = (by: number, at: Point = seen) => {
    const before = now();
    const point = {
      x: before.x + (at.x - seen.x) / before.scale,
      y: before.y + (at.y - seen.y) / before.scale,
    };
    setChosen(zoomed(before, by, point));
  };
  useWheel(ground, zoom, keep);
  return { view, around, zoom, keep, fit: () => setChosen("whole"), drag: useDrag(ground, keep) };
}

// Two fingers on a trackpad move the ground as everywhere. With ctrl or cmd, or a pinch, they zoom.
function useWheel(
  ground: RefObject<HTMLElement | null>,
  zoom: (by: number, at: Point) => void,
  keep: () => void,
) {
  const turned = useEffectEvent((event: WheelEvent) => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    const { left, top } = ground.current?.getBoundingClientRect() ?? { left: 0, top: 0 };
    const by = Math.exp(-Math.max(-60, Math.min(60, event.deltaY)) * 0.008);
    zoom(by, { x: event.clientX - left, y: event.clientY - top });
  });
  // The place the person scrolled to stays, also when a card grows or a panel opens afterwards.
  const byHand = useRef(false);
  const stopped = useEffectEvent(() => {
    if (byHand.current) keep();
    byHand.current = false;
  });
  useEffect(() => {
    const element = ground.current;
    if (!element) return undefined;
    const started = () => {
      byHand.current = true;
    };
    const ends = new AbortController();
    const { signal } = ends;
    element.addEventListener("wheel", (event) => turned(event), { passive: false, signal });
    element.addEventListener("wheel", started, { passive: true, signal });
    element.addEventListener("touchmove", started, { passive: true, signal });
    element.addEventListener("scrollend", () => stopped(), { signal });
    return () => ends.abort();
  }, [ground]);
}

// Dragging the empty ground with the mouse moves it. A finger already does that by itself.
function useDrag(ground: RefObject<HTMLElement | null>, keep: () => void) {
  const from = useRef<Point | null>(null);
  const end = () => {
    if (from.current) keep();
    from.current = null;
    ground.current?.removeAttribute("data-moving");
  };
  return {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      const onSomething = (event.target as Element).closest("[data-step], button, a, input");
      if (event.pointerType !== "mouse" || event.button !== 0 || onSomething) return;
      from.current = { x: event.clientX, y: event.clientY };
      event.currentTarget.setPointerCapture(event.pointerId);
      event.currentTarget.setAttribute("data-moving", "");
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      if (!from.current) return;
      const { clientX: x, clientY: y } = event;
      event.currentTarget.scrollBy(from.current.x - x, from.current.y - y);
      from.current = { x, y };
    },
    onPointerUp: end,
    onPointerCancel: end,
  };
}
