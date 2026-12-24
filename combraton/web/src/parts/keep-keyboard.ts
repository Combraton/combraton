/**
 * A `ref` for the place around buttons that go away or turn off when pressed, such as Undo. The
 * keyboard then stays in that place and is not thrown to the top of the page. Give it `tabIndex={-1}`.
 */
export function keepKeyboard(place: HTMLElement | null) {
  if (!place) return undefined;
  let last: Element | null = null;
  const remember = ({ target }: Event) => {
    last = target instanceof Element ? target : null;
  };
  const observer = new MutationObserver(() => {
    if (!last || (last.isConnected && !last.matches(":disabled"))) return;
    // Never taken away from where the person has gone meanwhile.
    const at = document.activeElement;
    if (at !== document.body && at !== last) return;
    last = null;
    place.focus({ preventScroll: true });
  });
  observer.observe(place, { subtree: true, childList: true, attributeFilter: ["disabled"] });
  place.addEventListener("focusin", remember);
  return () => {
    observer.disconnect();
    place.removeEventListener("focusin", remember);
  };
}
