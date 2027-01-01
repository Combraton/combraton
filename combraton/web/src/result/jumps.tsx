// The ways through a long result, in a line that stays in sight while it scrolls.
import { many } from "../files/file-words.ts";
import { useOpen } from "../files/kept-open.ts";
import { scrollIntoSight } from "../parts/into-sight.ts";
import { type ResultPart, useKeptResult } from "./kept-result.ts";

// Brings a part of the page into sight once it is drawn, with the keyboard on it.
const goTo = (level: Element | null, selector: string) =>
  requestAnimationFrame(() => {
    const part = level?.querySelector(selector);
    if (!(part instanceof HTMLElement)) return;
    scrollIntoSight(part, { block: "start" });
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
