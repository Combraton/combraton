// oxlint-disable effecttsgo/global-timers -- A moment of rest on the screen, with no Effect runtime.
import { type RefObject, useEffect, useEffectEvent } from "react";

// So long after a change everything has found its place, and while it is scrolled, so often.
const rest = 100;

/**
 * Calls `look` a moment after anything on a page moved, grew or changed, as long as it is `needed`,
 * and again while `look` says that only time is missing. It goes on while a window is open over the
 * page, because closing that one changes nothing here.
 */
export function useLooks(
  page: RefObject<HTMLElement | null>,
  needed: boolean,
  look: (page: HTMLElement) => boolean,
) {
  const looks = useEffectEvent(look);
  useEffect(() => {
    const element = page.current;
    if (!element || !needed) return undefined;
    let waits: ReturnType<typeof setTimeout> | undefined;
    const soon = () => {
      waits ??= setTimeout(() => {
        waits = undefined;
        if (looks(element) || document.querySelector("dialog[open]")) soon();
      }, rest);
    };
    // At once, because a hidden page has slow clocks.
    const comesOrGoes = () => (document.hidden ? void looks(element) : soon());
    const ends = new AbortController();
    const { signal } = ends;
    // A scroll does not rise to the places around it, but it can be heard on its way down.
    element.addEventListener("scroll", soon, { capture: true, passive: true, signal });
    window.addEventListener("resize", soon, { signal });
    document.addEventListener("visibilitychange", comesOrGoes, { signal });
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
