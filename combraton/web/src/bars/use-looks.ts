// oxlint-disable effecttsgo/global-timers -- A moment of rest on the screen, with no Effect runtime.
import { type RefObject, useEffect, useEffectEvent } from "react";

// So long after a change everything has found its place, and while it is scrolled, so often.
const rest = 100;

/**
 * Calls `look` a moment after anything on a page moved, grew or changed, as long as it is `needed`.
 * While a window is open over the page nobody reads there, so it waits until that is closed.
 */
export function useLooks(
  page: RefObject<HTMLElement | null>,
  needed: boolean,
  look: (page: HTMLElement) => void,
) {
  const looks = useEffectEvent(look);
  useEffect(() => {
    const element = page.current;
    if (!element || !needed) return undefined;
    let waits: ReturnType<typeof setTimeout> | undefined;
    const soon = () => {
      waits ??= setTimeout(() => {
        waits = undefined;
        if (document.querySelector("dialog[open]")) soon();
        else looks(element);
      }, rest);
    };
    const ends = new AbortController();
    const { signal } = ends;
    // A scroll does not rise to the places around it, but it can be heard on its way down.
    element.addEventListener("scroll", soon, { capture: true, passive: true, signal });
    window.addEventListener("resize", soon, { signal });
    const changes = new MutationObserver(soon);
    const attributeFilter = ["style", "class", "data-more", "inert"];
    changes.observe(element, {
      childList: true,
      subtree: true,
      characterData: true,
      attributeFilter,
    });
    const sizes = new ResizeObserver(soon);
    for (const one of element.querySelectorAll("main, [data-covers]")) sizes.observe(one);
    soon();
    return () => {
      clearTimeout(waits);
      ends.abort();
      changes.disconnect();
      sizes.disconnect();
    };
  }, [page, needed]);
}
