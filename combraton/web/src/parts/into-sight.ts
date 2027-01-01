// The style that says whether a person can scroll this box. What `body` says counts for the whole window, and
// then it is `html` that moves, unless that says something itself.
function scrollStyleOf(box: Element): CSSStyleDeclaration {
  const own = getComputedStyle(box);
  const isWindow = box === document.documentElement && own.overflowY === "visible";
  return isWindow ? getComputedStyle(document.body) : own;
}

// Remembers where the boxes stand that nobody can scroll, and gives the way to put them back.
function holdStill(part: Element): () => void {
  const back: (() => void)[] = [];
  for (let up = part.parentElement; up; up = up.parentElement) {
    const box = up;
    const { scrollTop, scrollLeft } = box;
    const { overflowX, overflowY } = scrollStyleOf(box);
    if (overflowY === "hidden") back.push(() => void (box.scrollTop = scrollTop));
    if (overflowX === "hidden") back.push(() => void (box.scrollLeft = scrollLeft));
  }
  return () => back.forEach((put) => put());
}

/**
 * Brings a part of the page into sight at once, and by default no further than needed. Use it in place of
 * `scrollIntoView`, which also moves boxes that nobody can scroll back: the top line of the page was gone.
 */
export function scrollIntoSight(
  part: Element | null | undefined,
  to: Pick<ScrollIntoViewOptions, "block" | "inline"> = { block: "nearest" },
): void {
  if (!part) return;
  const putBack = holdStill(part);
  part.scrollIntoView({ ...to, behavior: "instant" });
  putBack();
}
