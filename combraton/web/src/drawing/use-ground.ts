// oxlint-disable effecttsgo/global-timers -- A pause of the hand on screen, with no Effect runtime.
// The ground as the person moves it: its size, the wheel, and dragging.
import {
  type RefObject,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import type { Point } from "./geometry.ts";
import { usePress } from "./use-press.ts";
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
  /** The ground was scrolled a little, by whatever way. */
  onScroll: () => void,
  /** It stands still again. */
  onStill: () => void,
) {
  const turned = useEffectEvent((event: WheelEvent) => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    const { left, top } = ground.current?.getBoundingClientRect() ?? { left: 0, top: 0 };
    const by = Math.exp(-Math.max(-60, Math.min(60, event.deltaY)) * 0.008);
    zoom(by, { x: event.clientX - left, y: event.clientY - top });
  });
  const moved = useEffectEvent(onScroll);
  const stopped = useEffectEvent(onStill);
  useEffect(() => {
    const element = ground.current;
    if (!element) return undefined;
    const ends = new AbortController();
    const { signal } = ends;
    element.addEventListener("wheel", (event) => turned(event), { passive: false, signal });
    // Not every browser tells when a scroll has ended.
    let still: ReturnType<typeof setTimeout> | undefined;
    const scrolled = () => {
      moved();
      clearTimeout(still);
      still = setTimeout(() => stopped(), 150);
    };
    element.addEventListener("scroll", scrolled, { passive: true, signal });
    return () => {
      clearTimeout(still);
      ends.abort();
    };
  }, [ground]);
}

/** Dragging the empty ground with the mouse moves it. A finger already does that by itself. */
export function useDrag(ground: RefObject<HTMLElement | null>) {
  const last = useRef<Point>({ x: 0, y: 0 });
  const end = () => ground.current?.removeAttribute("data-moving");
  return usePress<"ground">({
    find: ({ target, pointerType }) => {
      const onSomething = (target as Element).closest(
        "[data-step], [role='button'], button, a, input",
      );
      return pointerType === "mouse" && !onSomething ? "ground" : null;
    },
    onMove: (_what, { at, from }, isFirst) => {
      const before = isFirst ? from : last.current;
      last.current = at;
      ground.current?.setAttribute("data-moving", "");
      ground.current?.scrollBy(before.x - at.x, before.y - at.y);
    },
    onDrop: end,
    onCancel: end,
  });
}
