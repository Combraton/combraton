// What somebody reads stays where it is on the screen when something above it grows or goes away.
// Whoever only watches has the top of the list before them, and nothing scrolls.

/** Put on what a person reads as one, such as the heading of a file. */
export const readable = { "data-reads": "" } as const;
/** The same for a line of a change. Lines count more, because one looks at them longer. */
export const readableLine = { "data-reads": "line" } as const;

type Seen = ReadonlyMap<Element, number>;

const topOf = (one: Element) => one.getBoundingClientRect().top;

/** The box in which this place scrolls. */
function scrollerOf(place: HTMLElement): HTMLElement | null {
  for (let one = place.parentElement; one; one = one.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(one).overflowY)) return one;
  }
  return null;
}

/** What can be read now in the box that scrolls, and where it stands. `all` stand below each other. */
function lookAt(all: readonly Element[], scroller: HTMLElement): Map<Element, number> {
  const box = scroller.getBoundingClientRect();
  // With thousands of files, only a few are measured: it halves what is left until it has the first.
  let [from, to] = [0, all.length];
  while (from < to) {
    const middle = Math.floor((from + to) / 2);
    const isAbove = (all[middle]?.getBoundingClientRect().bottom ?? 0) <= box.top;
    if (isAbove) from = middle + 1;
    else to = middle;
  }
  const seen = new Map<Element, number>();
  for (let one = all[from]; one !== undefined; one = all[from]) {
    const top = topOf(one);
    if (top >= box.bottom) break;
    seen.set(one, top);
    from += 1;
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

/** Tells the scrolling of the person from ours, of which the browser tells in the same way. */
function scrollOf(box: HTMLElement) {
  let ours: number | null = null;
  let isTheirs = box.scrollTop > 0;
  return {
    /** The person scrolled away from the top. */
    isTheirs: () => isTheirs,
    onScroll: () => {
      if (box.scrollTop === ours) return;
      ours = null;
      isTheirs = box.scrollTop > 0;
    },
    to: (top: number) => {
      if (Math.abs(box.scrollTop - top) < 1) return;
      box.scrollTop = top;
      ours = box.scrollTop;
    },
  };
}

// The person has the pointer or the keyboard in the list.
function isBusyIn(place: HTMLElement): boolean {
  const list = place.querySelector("ul");
  return list !== null && (list.matches(":hover") || list.contains(document.activeElement));
}

/** What the person sees of the list, as it was at the last look, and what they pressed in it. */
function sightOf(place: HTMLElement, scroller: HTMLElement) {
  let all: readonly Element[] | null = null;
  let seen: Seen = new Map();
  let seenAt = 0;
  // `isNew` until the browser has drawn what the press led to, however long that takes.
  let pressed: { readonly on: Element; isNew: boolean; isBusy: boolean } | null = null;
  const look = () => {
    all ??= [...place.querySelectorAll("[data-reads]")];
    const now = lookAt(all, scroller);
    if (pressed !== null) {
      now.set(pressed.on, topOf(pressed.on));
      const busy = pressed.on.closest("li")?.querySelector("[aria-busy='true']");
      pressed.isBusy = busy !== null && busy !== undefined;
    }
    [seen, seenAt] = [now, scroller.scrollTop];
  };
  return {
    look,
    onPress: ({ target }: MouseEvent) => {
      const on = target instanceof Element ? target.closest("button") : null;
      const press = on && { on, isNew: true, isBusy: false };
      pressed = press;
      look();
      requestAnimationFrame(() => {
        if (press !== null) press.isNew = false;
      });
    },
    /** How much more stands above it since the last look, after a change of the list. */
    grownBy: () => {
      all = null;
      const own =
        pressed?.on.isConnected && (pressed.isNew || pressed.isBusy) && seen.get(pressed.on);
      const by = pressed && typeof own === "number" ? topOf(pressed.on) - own : movedBy(seen);
      // The person can have scrolled since then. That moved the lines too, and nothing grew.
      return by + scroller.scrollTop - seenAt;
    },
  };
}

/** The place around a list that changes by itself. */
export interface KeptPlace {
  readonly ref: (place: HTMLElement | null) => (() => void) | undefined;
  /** The person opened a file, scrolled, or is in the list. Else they only watch. */
  readonly isRead: () => boolean;
}

/**
 * When the list changes, the box around it scrolls as far as most of the visible lines went. After a
 * press of the person, what they pressed stays, also until the answer to it is there (`aria-busy`).
 */
export function keptPlace(hasOpen: () => boolean): KeptPlace {
  let isRead = () => false;
  const follow = (place: HTMLElement, scroller: HTMLElement) => {
    const scroll = scrollOf(scroller);
    isRead = () => hasOpen() || scroll.isTheirs() || isBusyIn(place);
    const { look, onPress, grownBy } = sightOf(place, scroller);
    // The browser tells of a scroll once for each picture that it draws, so nothing looks oftener.
    const onScroll = () => {
      scroll.onScroll();
      look();
    };
    const changes = new MutationObserver(() => {
      const by = grownBy();
      scroll.to(isRead() ? scroller.scrollTop + by : 0);
      look();
    });
    changes.observe(place, { childList: true, subtree: true, characterData: true });
    // Another width breaks the lines anew. That moves everything, and there is no place to keep.
    const sizes = new ResizeObserver(look);
    sizes.observe(scroller);
    scroller.addEventListener("scroll", onScroll, { passive: true });
    place.addEventListener("click", onPress, true);
    look();
    return () => {
      isRead = () => false;
      changes.disconnect();
      sizes.disconnect();
      scroller.removeEventListener("scroll", onScroll);
      place.removeEventListener("click", onPress, true);
    };
  };
  return {
    isRead: () => isRead(),
    ref: (place) => {
      const scroller = place && scrollerOf(place);
      return place && scroller ? follow(place, scroller) : undefined;
    },
  };
}
