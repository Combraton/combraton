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

const fromEnd = ({ scrollHeight, scrollTop, clientHeight }: HTMLElement) =>
  scrollHeight - scrollTop - clientHeight;

/** The place around the lines of a chat. */
export interface AtTheEnd {
  readonly ref: (place: HTMLElement | null) => (() => void) | undefined;
  /** Goes to the end again, such as for words that the person just sent. */
  readonly toEnd: () => void;
  /** Call it before older lines come in above: what is read then stays where it is. */
  readonly keep: () => void;
}

/** Follows the end of the lines in it for as long as the person is there. */
export function atTheEnd(): AtTheEnd {
  let around: HTMLElement | null = null;
  let isAtEnd = true;
  // How far from the end the person was when older lines were asked for.
  let kept: number | null = null;
  const follow = () => {
    const scroller = around && scrollerOf(around);
    if (scroller === null) return;
    if (isAtEnd) scroller.scrollTop = scroller.scrollHeight;
    else if (kept !== null) scroller.scrollTop += fromEnd(scroller) - kept;
    kept = null;
  };
  return {
    toEnd: () => {
      isAtEnd = true;
      follow();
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
          isAtEnd = fromEnd(target) < near;
        }
      };
      const sizes = new ResizeObserver(follow);
      sizes.observe(place);
      const scroller = scrollerOf(place);
      if (scroller) sizes.observe(scroller);
      // A scroll does not bubble, but it can be heard on its way down.
      window.addEventListener("scroll", onScroll, { capture: true, passive: true });
      window.addEventListener("resize", follow);
      follow();
      return () => {
        sizes.disconnect();
        window.removeEventListener("scroll", onScroll, { capture: true });
        window.removeEventListener("resize", follow);
      };
    },
  };
}
