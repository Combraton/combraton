// The ground as the person moves it: its size, the wheel, and dragging.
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
import type { Size } from "./view.ts";

/** How large the ground is on the screen, also after a panel opened or the window changed. */
export function useSize(place: RefObject<HTMLElement | null>): Size {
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

/**
 * Two fingers on a trackpad move the ground as everywhere. With ctrl or cmd, or a pinch, they zoom.
 */
export function useWheel(
  ground: RefObject<HTMLElement | null>,
  zoom: (by: number, at: Point) => void,
  // The ground stands still after it was scrolled, by whatever way.
  onStill: (element: HTMLElement) => void,
) {
  const turned = useEffectEvent((event: WheelEvent) => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    const { left, top } = ground.current?.getBoundingClientRect() ?? { left: 0, top: 0 };
    const by = Math.exp(-Math.max(-60, Math.min(60, event.deltaY)) * 0.008);
    zoom(by, { x: event.clientX - left, y: event.clientY - top });
  });
  const stopped = useEffectEvent(onStill);
  useEffect(() => {
    const element = ground.current;
    if (!element) return undefined;
    const ends = new AbortController();
    const { signal } = ends;
    element.addEventListener("wheel", (event) => turned(event), { passive: false, signal });
    element.addEventListener("scrollend", () => stopped(element), { signal });
    return () => ends.abort();
  }, [ground]);
}

/** Dragging the empty ground with the mouse moves it. A finger already does that by itself. */
export function useDrag(ground: RefObject<HTMLElement | null>, keep: () => void) {
  const from = useRef<Point | null>(null);
  const end = () => {
    if (from.current) keep();
    from.current = null;
    ground.current?.removeAttribute("data-moving");
  };
  return {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      const onSomething = (event.target as Element).closest(
        "[data-step], [role='button'], button, a, input",
      );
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
