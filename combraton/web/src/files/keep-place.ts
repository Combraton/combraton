// What somebody reads stays where it is on the screen when something above it grows or goes away.

/** Put on what a person reads as one, such as the heading of a file. */
export const readable = { "data-reads": "" } as const;
/** The same for a line of a change. Lines count more, because one looks at them longer. */
export const readableLine = { "data-reads": "line" } as const;

type Seen = ReadonlyMap<Element, number>;

// So far apart are the points at which it looks what is there. A line is hardly lower.
const EVERY = 16;
// What changes so soon after a press is the person's own doing.
const OWN_DOING = 100;

const topOf = (one: Element) => one.getBoundingClientRect().top;

/** The box in which this place scrolls. */
export function scrollerOf(place: HTMLElement): HTMLElement | null {
  for (let one = place.parentElement; one; one = one.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(one).overflowY)) return one;
  }
  return null;
}

/** What can be read now in the box that scrolls, and where it stands. */
function lookAt(place: HTMLElement, scroller: HTMLElement): Map<Element, number> {
  const box = scroller.getBoundingClientRect();
  const seen = new Map<Element, number>();
  for (let y = box.top + 2; y < box.bottom; y += EVERY) {
    // A menu that lies over the page hides nothing here: what is under it counts too.
    for (const at of document.elementsFromPoint(box.left + box.width / 2, y)) {
      const one = at.closest("[data-reads]");
      if (one === null || !place.contains(one)) continue;
      seen.set(one, topOf(one));
      break;
    }
  }
  return seen;
}

/** How far most of what was seen has moved, or 0 when nothing of it is left. */
function movedBy(seen: Seen): number {
  const all = [...seen].filter(([one]) => one.isConnected);
  const lines = all.filter(([one]) => one.getAttribute("data-reads") === "line");
  const counts = new Map<number, number>();
  for (const [one, top] of lines.length > 0 ? lines : all) {
    const by = Math.round(topOf(one) - top);
    counts.set(by, (counts.get(by) ?? 0) + 1);
  }
  const [most] = [...counts].toSorted(([, one], [, other]) => other - one);
  return most?.[0] ?? 0;
}

/**
 * A `ref` for the place around a list that changes by itself. When it does, the box around it scrolls
 * as far as most of the visible lines went. After a press of the person, what they pressed stays,
 * also until the answer to it is there (`aria-busy`).
 */
export function keepPlace(place: HTMLElement | null) {
  const scroller = place && scrollerOf(place);
  if (!place || !scroller) return undefined;
  let seen: Seen = new Map();
  let pressed: { readonly on: Element; readonly at: number; isBusy: boolean } | null = null;
  const look = () => {
    const now = lookAt(place, scroller);
    if (pressed !== null) {
      now.set(pressed.on, topOf(pressed.on));
      const busy = pressed.on.closest("li")?.querySelector("[aria-busy='true']");
      pressed.isBusy = busy !== null && busy !== undefined;
    }
    seen = now;
  };
  const onPress = ({ target, timeStamp }: MouseEvent) => {
    const on = target instanceof Element ? target.closest("button") : null;
    pressed = on && { on, at: timeStamp, isBusy: false };
    look();
  };
  const onChange = () => {
    const own =
      pressed?.on.isConnected &&
      (pressed.isBusy || performance.now() - pressed.at < OWN_DOING) &&
      seen.get(pressed.on);
    const by = pressed && typeof own === "number" ? topOf(pressed.on) - own : movedBy(seen);
    if (Math.abs(by) >= 1) scroller.scrollTop += by;
    look();
  };
  const changes = new MutationObserver(onChange);
  changes.observe(place, { childList: true, subtree: true, characterData: true });
  // Another width breaks the lines anew. That moves everything, and there is no place to keep.
  const sizes = new ResizeObserver(look);
  sizes.observe(scroller);
  scroller.addEventListener("scroll", look, { passive: true });
  place.addEventListener("click", onPress, true);
  look();
  return () => {
    changes.disconnect();
    sizes.disconnect();
    scroller.removeEventListener("scroll", look);
    place.removeEventListener("click", onPress, true);
  };
}
