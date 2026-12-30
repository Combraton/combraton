// The ways through a long result, in a line that stays in sight while it scrolls.
import { many } from "../files/file-words.ts";
import { useOpen } from "../files/kept-open.ts";
import { type ResultPart, useKeptResult } from "./kept-result.ts";

const scrolls = (box: Element) =>
  /auto|scroll/.test(getComputedStyle(box).overflowY) && box.scrollHeight > box.clientHeight;

// Moves only what a person can scroll back. `scrollIntoView` moves all that is around it too, and with
// large letters it pushed the head of the page out of the window for good.
function scrollTo(part: Element) {
  let box = part.parentElement;
  while (box && !scrolls(box)) box = box.parentElement;
  if (!box) return;
  const margin = Number.parseFloat(getComputedStyle(part).scrollMarginTop) || 0;
  box.scrollTop += part.getBoundingClientRect().top - box.getBoundingClientRect().top - margin;
}

// Brings a part of the page into sight once it is drawn, with the keyboard on it.
const goTo = (level: Element | null, selector: string) =>
  requestAnimationFrame(() => {
    const part = level?.querySelector(selector);
    if (!(part instanceof HTMLElement)) return;
    scrollTo(part);
    if (part.tabIndex < 0) part.tabIndex = -1;
    part.focus({ preventScroll: true });
  });

interface Way {
  readonly words: string;
  readonly to: string;
  /** What has to be open before it can be seen. */
  readonly opens?: ResultPart;
}

const partOf = (name: string) => `[data-result="${name}"]`;

interface Parts {
  readonly hasTable: boolean;
  /** How many files there are, in the project and outside. */
  readonly files: number;
  readonly points: number;
}

function waysTo({ hasTable, files, points }: Parts): readonly Way[] {
  const answer: Way = { words: "The whole answer", to: partOf("answer"), opens: "answer" };
  const table: Way = { words: "Table", to: `${partOf("answer")} table`, opens: "answer" };
  const open: Way = {
    words: `${points} not checked`,
    to: partOf("notChecked"),
    opens: "notChecked",
  };
  return [
    answer,
    ...(hasTable ? [table] : []),
    ...(files > 0 ? [{ words: many(files, "file"), to: partOf("files") }] : []),
    ...(points > 0 ? [open] : []),
  ];
}

/** Leads to the whole answer, its first table, the files and what was not checked, where they are. */
export function Jumps({ runId, ...parts }: Parts & { readonly runId: string }) {
  const { open } = useKeptResult(runId);
  const isOpen = useOpen(open);
  return (
    <nav
      aria-label="Parts of the result"
      className="sticky top-0 z-1 flex flex-wrap gap-x-3.5 gap-y-1 border-b bg-card px-5 py-2 text-[0.8125rem] text-muted-foreground"
    >
      {waysTo(parts).map(({ words, to, opens }) => (
        <button
          key={words}
          type="button"
          className="cursor-pointer rounded-sm font-semibold whitespace-nowrap underline decoration-input underline-offset-3 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          onClick={({ currentTarget }) => {
            if (opens && !isOpen.has(opens)) open.turn(opens);
            // What is not checked stands below the part that scrolls, so all of the level is searched.
            goTo(currentTarget.closest("[data-level]"), to);
          }}
        >
          {words}
        </button>
      ))}
    </nav>
  );
}
