// What a person can really see of a page: nothing cuts it off, covers it, or fades over it.

// Two words that stand beside each other are in one line.
function inLines(words: readonly DOMRect[]): readonly DOMRect[] {
  const lines: DOMRect[] = [];
  for (const word of words) {
    const last = lines.at(-1);
    if (!last || word.top > last.top + last.height / 2) {
      lines.push(word);
      continue;
    }
    const [left, top] = [Math.min(last.left, word.left), Math.min(last.top, word.top)];
    const [right, bottom] = [Math.max(last.right, word.right), Math.max(last.bottom, word.bottom)];
    lines[lines.length - 1] = new DOMRect(left, top, right - left, bottom - top);
  }
  return lines;
}

/** The lines of a text, as they are broken on the screen now. */
export function linesOf(text: Element): readonly DOMRect[] {
  const nodes = document.createTreeWalker(text, NodeFilter.SHOW_TEXT);
  const found: DOMRect[] = [];
  while (nodes.nextNode()) {
    const { currentNode } = nodes;
    // What stands between two words can reach out of a line, and there is nothing in it to see.
    if (currentNode.textContent?.trim() === "") continue;
    const all = document.createRange();
    all.selectNodeContents(currentNode);
    // A line break has a box too, without any width.
    found.push(...[...all.getClientRects()].filter(({ width, height }) => width > 0 && height > 0));
  }
  return inLines(found);
}

/** The first and the last of them. */
export function ends(text: Element): readonly [DOMRect, DOMRect] {
  const lines = linesOf(text);
  return [lines[0]!, lines.at(-1)!];
}

const touches = (one: DOMRect, other: DOMRect) =>
  one.left < other.right - 1 &&
  other.left < one.right - 1 &&
  one.top < other.bottom - 1 &&
  other.top < one.bottom - 1;

/** Whether nothing hides any of `box`, which is `one` or a part of it. */
export function isClear(box: DOMRect, one: Element): boolean {
  for (let up = one.parentElement; up; up = up.parentElement) {
    const { left, right, top, bottom } = up.getBoundingClientRect();
    const isCut =
      box.left < left - 1 || box.right > right + 1 || box.top < top - 1 || box.bottom > bottom + 1;
    if (isCut && getComputedStyle(up).overflow !== "visible") return false;
  }
  // A panel lies over the bar of the drawing, or beside it. Only its own parts cover what is in it.
  const place = one.closest("aside") ?? document;
  const over = [...place.querySelectorAll("[data-covers], [data-more], aside")];
  return over.every((cover) => cover.contains(one) || !touches(box, coveredBy(cover)));
}

// Below the bar, and above the strip, a little of the drawing shows. Nobody reads there.
function coveredBy(cover: Element): DOMRect {
  const { x, y, width, height, top, bottom } = cover.getBoundingClientRect();
  const main = cover.matches("[data-covers]") ? cover.closest("main") : null;
  if (!main) return new DOMRect(x, y, width, height);
  const place = main.getBoundingClientRect();
  return top - place.top < place.bottom - bottom
    ? new DOMRect(place.x, place.y, place.width, bottom - place.top)
    : new DOMRect(place.x, top, place.width, place.bottom - top);
}

/** Letters twice as large, or as large as it says, until the test ends. */
export function largeLetters(size = "200%") {
  document.documentElement.style.fontSize = size;
  return { [Symbol.dispose]: () => void (document.documentElement.style.fontSize = "") };
}
