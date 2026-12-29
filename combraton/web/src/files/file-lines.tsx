// What stands under the name of an open file: its changed lines, or a sentence about why there are none.
import type { OpenWhere, RunFileLines } from "@combraton/drawing/views";
import { type ReactNode, useState } from "react";

import { Button } from "../parts/button.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import {
  cannotShow,
  howWords,
  many,
  nameAndFolder,
  noLinesWords,
  sizeWords,
} from "./file-words.ts";
import type { Followed } from "./follower.ts";
import { OpenFile } from "./open-in.tsx";
import { PatchLinesView, usePlaces } from "./patch-lines-view.tsx";
import { endsWords } from "./patch-rows.ts";

/** What is shown of one file, by the names that `runFileLines` has for it. */
export type ShownLines = Pick<
  RunFileLines,
  | "path"
  | "movedFrom"
  | "how"
  | "added"
  | "removed"
  | "patch"
  | "noLines"
  | "isCut"
  | "firstLine"
  | "bytesBefore"
  | "bytesNow"
> & {
  /** Something else that the lines alone do not tell. */
  readonly note?: string;
};

/** Where a file opens, or why it does not, in a sentence. It is empty when other words say it already. */
export type OpensAt = OpenWhere | string;

const beside = "flex flex-wrap items-center gap-x-2 gap-y-1.5 py-1.75 ps-8.5 pe-3.5 text-xs";

// The person asks first for lines that are only the beginning of very many.
function Beginning({
  lines,
  shown,
  ends,
  open,
  children,
}: {
  readonly lines: ShownLines;
  readonly shown: number;
  /** What the lines do not show about their ends. */
  readonly ends: string;
  readonly open: ReactNode;
  readonly children: ReactNode;
}) {
  const [isShown, setShown] = useState(false);
  const all = many((lines.added ?? 0) + (lines.removed ?? 0), "changed line");
  return (
    <>
      <div className="flex flex-col gap-2 py-3 ps-8.5 pe-3.5 text-[0.8125rem]">
        <p>
          {lines.note ?? `This file has ${all}. That is too many to show here.`}
          {isShown ? ` Below is only the beginning, ${many(shown, "line")}. ${ends}` : ""}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {open}
          <Button size="small" className="min-h-6.5!" onClick={() => setShown(!isShown)}>
            {isShown ? "Hide them again" : `Show the first ${many(shown, "line")}`}
          </Button>
        </div>
      </div>
      {isShown ? children : null}
    </>
  );
}

// A file that is listed did change. So where nothing else says why no line stands here, this does.
function whyNone({ noLines, path, note }: ShownLines, places: number): string {
  if (noLines !== null) return noLinesWords(noLines, path);
  return places === 0 && note === undefined ? cannotShow : "";
}

function Shown({ lines, opensAt }: { readonly lines: ShownLines; readonly opensAt: OpensAt }) {
  const { path, patch, noLines, firstLine } = lines;
  const { name } = nameAndFolder(path);
  const { places, isAll, setAll } = usePlaces(patch);
  const more = places.length - 1;
  const why = whyNone(lines, places.length);
  const size = noLines === "notText" || noLines === "tooLarge" ? sizeWords(lines) : "";
  const closed = typeof opensAt === "string" ? opensAt : "";
  const ends = endsWords(places);
  const said = [howWords(lines), lines.note ?? "", why, size, ends, closed]
    .filter((one) => one !== "")
    .join(" ");
  const open =
    typeof opensAt === "string" ? null : (
      <OpenFile where={opensAt} {...{ path, name }} line={firstLine} />
    );
  if (lines.isCut) {
    const shown = places.reduce((sum, place) => sum + place.lines.length, 0);
    return (
      <Beginning {...{ lines, shown, ends, open }}>
        <PatchLinesView {...{ places, name }} />
      </Beginning>
    );
  }
  return (
    <>
      <div className={`${beside} empty:hidden`}>
        {said === "" ? null : (
          <p className="min-w-0 flex-[1_1_12rem] text-[0.8125rem] wrap-anywhere">{said}</p>
        )}
        {more > 0 ? (
          <button
            type="button"
            aria-expanded={isAll}
            onClick={() => setAll(!isAll)}
            className="cursor-pointer rounded-sm text-muted-foreground underline decoration-input underline-offset-3 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          >
            {isAll ? "Show only the first place" : `${many(more, "more place")} in this file`}
          </button>
        ) : null}
        {open === null ? null : (
          <div className="ms-auto flex max-w-full flex-wrap gap-2">{open}</div>
        )}
      </div>
      {places.length === 0 ? null : (
        <PatchLinesView places={isAll ? places : places.slice(0, 1)} name={name} />
      )}
    </>
  );
}

/** The change of one open file. The last answer stays while a new one is on its way. */
export function FileLines({
  answered: { value, problem },
  opensAt,
  onAgain,
}: {
  readonly answered: Pick<Followed<ShownLines>, "value" | "problem">;
  readonly opensAt: OpensAt;
  readonly onAgain: () => void;
}) {
  return (
    <div aria-busy={value === null && problem === null} className="border-t bg-background">
      {problem ? (
        <div className="px-3.5 py-2">
          <ProblemNote problem={problem}>
            <Button size="small" onClick={onAgain}>
              Try again
            </Button>
          </ProblemNote>
        </div>
      ) : null}
      {value === null ? (
        problem ? null : (
          <p role="status" className={`${beside} text-muted-foreground`}>
            Looking at this file…
          </p>
        )
      ) : (
        <Shown lines={value} opensAt={opensAt} />
      )}
    </div>
  );
}
