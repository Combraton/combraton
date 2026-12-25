// The lines from earlier work to the work that was given a note of it, and what they say.
import { type RefObject, useLayoutEffect, useState } from "react";

import type { HandedNote } from "./handed-notes.ts";

interface Point {
  readonly x: number;
  readonly y: number;
}

const curve = (a: Point, b: Point): string => {
  const middle = (a.y + b.y) / 2;
  return `M${a.x} ${a.y}C${a.x} ${middle} ${b.x} ${middle} ${b.x} ${b.y}`;
};

/** Where things stand on the page, from the upper left corner of `root`. */
function linesIn(root: HTMLElement): string {
  const from = root.getBoundingClientRect();
  const edges = (element: Element) => {
    const { left, right, top, bottom } = element.getBoundingClientRect();
    const x = Math.round((left + right) / 2 - from.left);
    return {
      top: { x, y: Math.round(top - from.top) },
      bottom: { x, y: Math.round(bottom - from.top) },
    };
  };
  const cardOf = (kind: "earlier" | "now", id: string | undefined) =>
    root.querySelector(`[data-${kind}="${CSS.escape(id ?? "")}"]`);
  return [...root.querySelectorAll<HTMLElement>("[data-handed]")]
    .flatMap((words) => {
      const [earlier, later] = [
        cardOf("earlier", words.dataset.handed),
        cardOf("now", words.dataset.to),
      ];
      if (!earlier || !later) return [];
      const said = edges(words);
      return [curve(edges(earlier).bottom, said.top), curve(said.bottom, edges(later).top)];
    })
    .join("");
}

/**
 * The lines behind the cards of `root`. They are drawn again when something there has another size.
 * Give it another `key` when other cards stand there.
 */
export function HandedLines({ root }: { readonly root: RefObject<HTMLElement | null> }) {
  const [lines, setLines] = useState("");
  useLayoutEffect(() => {
    const element = root.current;
    if (!element) return undefined;
    const measure = () => setLines(linesIn(element));
    const sizes = new ResizeObserver(measure);
    sizes.observe(element);
    for (const part of element.querySelectorAll("[data-earlier], [data-now], [data-handed]")) {
      sizes.observe(part);
    }
    return () => sizes.disconnect();
  }, [root]);
  return (
    <svg aria-hidden fill="none" className="pointer-events-none absolute inset-0 size-full">
      <path d={lines} strokeWidth="1.8" className="stroke-line-loud" />
    </svg>
  );
}

/** What earlier work gave to the work of the card below. The lines lead to it and on from it. */
export function HandedWords({
  notes,
  to,
  title,
}: {
  readonly notes: readonly HandedNote[];
  /** The key of that card, and what it is called. */
  readonly to: string;
  readonly title: string;
}) {
  if (notes.length === 0) return null;
  return (
    <ul className="flex flex-wrap justify-center gap-x-6 gap-y-1 pt-7.5 text-[0.8125rem] text-muted-foreground">
      {notes.map(({ from, title: name, words }) => (
        <li
          key={from}
          data-handed={from}
          data-to={to}
          className="relative min-w-0 max-w-120 rounded-md bg-ground px-1.5 text-center"
        >
          <span className="sr-only">{`From “${name}” to “${title}”: `}</span>
          <span className="line-clamp-4 wrap-anywhere">{words}</span>
        </li>
      ))}
    </ul>
  );
}
