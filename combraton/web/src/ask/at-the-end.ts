// A chat opens at its end and goes on there. Whoever scrolled up reads, and then nothing moves.

// The box in which this place scrolls. In a low window or panel that is not the tab but all around it,
// and a keyboard on the screen can make a window low at any time.
function scrollerOf(place: HTMLElement): HTMLElement | null {
  for (let one = place.parentElement; one; one = one.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(one).overflowY)) return one;
  }
  return null;
}

// So near to the end a person still sees the last line.
const near = 48;

// The browser tells heights in whole pixels, but not where a box stands. Zoomed, its own end can be more than
// one pixel away by these numbers.
const rounded = 2;

// What stays free over something that is shown from its start.
const air = 12;

const fromEnd = ({ scrollHeight, scrollTop, clientHeight }: HTMLElement) =>
  scrollHeight - scrollTop - clientHeight;

// Whether it had to scroll: at the end of the chat the start of this place would be out of sight.
function scrollsToStart(scroller: HTMLElement, place: HTMLElement): boolean {
  const above = place.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
  const top = scroller.scrollTop + above - air;
  if (top >= scroller.scrollHeight - scroller.clientHeight) return false;
  scroller.scrollTop = top;
  return true;
}

// Hears every scroll, and everything that can make this place or the one around it another size.
function listen(place: HTMLElement, onScroll: (event: Event) => void, onSize: () => void) {
  const sizes = new ResizeObserver(onSize);
  sizes.observe(place);
  const scroller = scrollerOf(place);
  if (scroller) sizes.observe(scroller);
  // A scroll does not bubble, but it can be heard on its way down.
  window.addEventListener("scroll", onScroll, { capture: true, passive: true });
  window.addEventListener("resize", onSize);
  return () => {
    sizes.disconnect();
    window.removeEventListener("scroll", onScroll, { capture: true });
    window.removeEventListener("resize", onSize);
  };
}

// Whether the person is at the end after this scroll. The browser tells of a scroll only with its next
// picture, and by then more can stand below: how far away the end is says nothing about the person. Only
// a way up is theirs, because nothing here scrolls up without setting `last`. The browser does go up for a
// shorter text, but stands at the end then, and by part of a pixel when the page is zoomed.
function isAtEndAfter(scroller: HTMLElement, last: number, wasAtEnd: boolean): boolean {
  if (fromEnd(scroller) <= rounded) return true;
  if (scroller.scrollTop <= last - 1) return false;
  return wasAtEnd || (scroller.scrollTop > last && fromEnd(scroller) < near);
}

/** The place around the lines of a chat. */
export interface AtTheEnd {
  readonly ref: (place: HTMLElement | null) => (() => void) | undefined;
  /** Goes to the end again, such as for words that the person just sent. */
  readonly toEnd: () => void;
  /** Shows this from its start, where it is too high for its end to be in sight with it. */
  readonly fromStart: (place: HTMLElement) => void;
  /** Call it before older lines come in above: what is read then stays where it is. */
  readonly keep: () => void;
}

/** Follows the end of the lines in it for as long as the person is there. */
export function atTheEnd(): AtTheEnd {
  let around: HTMLElement | null = null;
  let isAtEnd = true;
  // Where it stood when this last looked.
  let last = 0;
  // How far from the end the person was when older lines were asked for.
  let kept: number | null = null;
  const follow = () => {
    const scroller = around && scrollerOf(around);
    if (scroller === null) return;
    if (isAtEnd) scroller.scrollTop = scroller.scrollHeight;
    else if (kept !== null) scroller.scrollTop += fromEnd(scroller) - kept;
    kept = null;
    last = scroller.scrollTop;
  };
  return {
    toEnd: () => {
      isAtEnd = true;
      follow();
    },
    fromStart: (place) => {
      const scroller = around && scrollerOf(around);
      // Whoever scrolled up reads something else.
      if (!scroller || !isAtEnd) return;
      isAtEnd = !scrollsToStart(scroller, place);
      last = scroller.scrollTop;
    },
    keep: () => {
      const scroller = around && scrollerOf(around);
      kept = scroller && fromEnd(scroller);
      isAtEnd = false;
    },
    ref: (place) => {
      around = place;
      if (place === null) return undefined;
      const onScroll = ({ target }: Event) => {
        if (target instanceof HTMLElement && target === scrollerOf(place)) {
          isAtEnd = isAtEndAfter(target, last, isAtEnd);
          // A way up that is too small to tell whose it is counts from where it began: a slow finger goes one
          // pixel with each picture.
          if (!isAtEnd || fromEnd(target) <= rounded) last = target.scrollTop;
          else last = Math.max(last, target.scrollTop);
        }
      };
      follow();
      return listen(place, onScroll, follow);
    },
  };
}
