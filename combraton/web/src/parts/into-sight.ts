// Remembers where the boxes stand that nobody can scroll, and gives the way to put them back.
function holdStill(part: Element): () => void {
  const back: (() => void)[] = [];
  for (let up = part.parentElement; up; up = up.parentElement) {
    const box = up;
    const { scrollTop, scrollLeft } = box;
    const { overflowX, overflowY } = getComputedStyle(box);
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
