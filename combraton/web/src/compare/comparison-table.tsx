// Both paths in the same rows: what was tried, what is proved, and what each choice leaves out.
import { commandLimit, showCommand, timeLine } from "@combraton/drawing";
import type { Comparison, PathName, RunView } from "@combraton/drawing/views";

import type { WorkPlace } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { CommandText } from "../parts/command-text.tsx";
import { StateWord, workLook } from "../parts/state-word.tsx";
import { branchWords, costWords, counted, isOver, pathNames, thePath } from "../receipt/words.ts";
import { oldList, Point } from "../result/not-checked.tsx";
import type { OpenPoint } from "../result/open-points.ts";
import {
  type CheckCell,
  type CheckRow,
  checkRows,
  leftOut,
  type Path,
  type Paths,
} from "./facts.ts";
import { PathTable, Row } from "./table.tsx";

function List({ items }: { readonly items: readonly string[] }) {
  return (
    <ul className="flex flex-col gap-1">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  );
}

// Only the name and the state are the column's heading: a screen reader says it at every cell.
function Head({ run }: { readonly run: RunView }) {
  return (
    <span className="flex flex-wrap items-center gap-2">
      <span>{pathNames[run.path]}</span>
      <StateWord {...workLook(run.state)} />
    </span>
  );
}

function Now({
  run,
  onPlace,
}: {
  readonly run: RunView;
  readonly onPlace: (place: Partial<WorkPlace>) => void;
}) {
  return (
    <div className="flex flex-col items-start gap-1">
      <span>{run.now}</span>
      <span className="flex flex-wrap gap-1">
        {run.requests.length > 0 ? (
          <Button size="small" onClick={() => onPlace({ page: "needsYou", runId: run.runId })}>
            Answer what waits
          </Button>
        ) : null}
        <Button
          look="quiet"
          size="small"
          className="-ml-2.5"
          aria-label={`Open the drawing of ${thePath[run.path]}`}
          onClick={() => onPlace({ runId: run.runId, paths: "one" })}
        >
          Open the drawing
        </Button>
      </span>
    </div>
  );
}

function Tried({ path }: { readonly path: Path }) {
  const { branchedFrom, workflow } = path.run;
  return (
    <div className="flex flex-col gap-1">
      <p className="whitespace-pre-line">{path.summary.approach}</p>
      {branchedFrom ? (
        <p className="text-muted-foreground">{branchWords(branchedFrom, workflow)}</p>
      ) : null}
    </div>
  );
}

// A command of several lines keeps them.
const Command = ({ children }: { readonly children: string }) => (
  <code className="block font-mono text-xs font-normal wrap-anywhere whitespace-pre-wrap text-muted-foreground">
    <CommandText>{showCommand(children)}</CommandText>
  </code>
);

function Outcome({ cell, shared }: { readonly cell: CheckCell | null; readonly shared: boolean }) {
  if (cell === null) return <p className="text-muted-foreground">This path has no such check.</p>;
  return (
    <div className="flex flex-col gap-0.5">
      <StateWord {...cell.look} />
      {shared ? null : <Command>{cell.command}</Command>}
      <span>{cell.line}</span>
    </div>
  );
}

function checkRow({ stepId, name, cells }: CheckRow) {
  const commands = [...new Set(cells.flatMap((cell) => (cell ? [cell.command] : [])))];
  const shared = commands.length === 1;
  const title = (
    <>
      <span className="block">Check: {name}</span>
      {shared ? <Command>{commands[0] ?? ""}</Command> : null}
    </>
  );
  return (
    <Row
      key={stepId}
      title={title}
      first={<Outcome cell={cells[0]} shared={shared} />}
      second={<Outcome cell={cells[1]} shared={shared} />}
    />
  );
}

const readWords = {
  reading: "Reading the rest…",
  old: oldList,
  lost: "The result of this path could not be read, so this may not be all.",
};

// What only this path has to own up to comes first. What both have is said to be on both.
function NotProved({ path, other }: { readonly path: Path; readonly other: Path }) {
  const { open, outside, result, receipt } = path;
  const isProved = receipt.proved.length > 0;
  const isOnBoth = ({ words, source }: OpenPoint) =>
    words !== outside?.words &&
    other.open.some((one) => one.words === words && one.source === source);
  const both = open
    .filter(isOnBoth)
    .map(({ words, source }) => ({ words: `${words} (on both paths)`, source }));
  const items = [...open.filter((item) => !isOnBoth(item)), ...both];
  return (
    <div className="flex flex-col gap-1.5">
      {open.length === 0 && !isProved ? (
        <p className="text-muted-foreground">No command checked this work.</p>
      ) : null}
      <ul className="flex flex-col gap-1.5 empty:hidden">
        {items.map((item, at) => (
          // An agent can write the same line twice.
          // oxlint-disable-next-line react/no-array-index-key -- the lines never change their order
          <Point key={at} {...item} />
        ))}
      </ul>
      {isProved ? <p className="text-[0.8125rem] text-muted-foreground">{commandLimit}</p> : null}
      {result === "read" ? null : (
        <p role="status" className="text-[0.8125rem] text-muted-foreground">
          {readWords[result]}
        </p>
      )}
    </div>
  );
}

function Along({ path }: { readonly path: Path }) {
  const { reviewRounds, wentWrong } = path.summary;
  const rounds =
    reviewRounds === 0
      ? "No review ran"
      : counted(reviewRounds, "round of review", "rounds of review");
  return <List items={[`${rounds}.`, ...wentWrong]} />;
}

function Size({ path }: { readonly path: Path }) {
  const { filesChanged, milliseconds } = path.summary;
  const isSecond = path.run.path === "second";
  return (
    <ul className="flex flex-col gap-1">
      <li>{counted(filesChanged, "file")} changed</li>
      <li>{timeLine(milliseconds)}</li>
      <li>{costWords(path.receipt)}</li>
      {isSecond ? (
        <li className="text-muted-foreground">Time and cost are for the steps it ran itself.</li>
      ) : null}
    </ul>
  );
}

// After a merge each column says what became of its path.
const Became = ({ path, merged }: { readonly path: Path; readonly merged: PathName }) =>
  merged === path.run.path ? (
    <p className="font-medium">You took this path.</p>
  ) : (
    <p className="text-muted-foreground">Not taken. It stays readable.</p>
  );

const soFar = (paths: Paths) => (paths.every(({ run }) => isOver(run)) ? "" : ", so far");

// What each path does not show, and what a person would lose by taking it.
function Missing({ paths, files }: { readonly paths: Paths; readonly files: Comparison["files"] }) {
  const [one, two] = paths;
  return (
    <>
      <Row
        title={`Not proved${soFar(paths)}`}
        first={<NotProved path={one} other={two} />}
        second={<NotProved path={two} other={one} />}
      />
      <Row
        title={`If you take it, you leave out${soFar(paths)}`}
        first={<List items={leftOut(paths, files, "first")} />}
        second={<List items={leftOut(paths, files, "second")} />}
      />
    </>
  );
}

/** The comparison at a glance. */
export function ComparisonTable({
  paths,
  files,
  merged,
  onPlace,
}: {
  readonly paths: Paths;
  readonly files: Comparison["files"];
  /** The path that is in the person's folder, or `null`. */
  readonly merged: PathName | null;
  readonly onPlace: (place: Partial<WorkPlace>) => void;
}) {
  const [one, two] = paths;
  return (
    <PathTable
      caption="The two paths, compared"
      first={<Head run={one.run} />}
      second={<Head run={two.run} />}
    >
      <Row
        title="How it stands"
        first={<Now run={one.run} onPlace={onPlace} />}
        second={<Now run={two.run} onPlace={onPlace} />}
      />
      <Row title="What it tried" first={<Tried path={one} />} second={<Tried path={two} />} />
      {checkRows(paths).map(checkRow)}
      <Missing paths={paths} files={files} />
      <Row title="On the way" first={<Along path={one} />} second={<Along path={two} />} />
      <Row
        title={`Size, time, cost${soFar(paths)}`}
        first={<Size path={one} />}
        second={<Size path={two} />}
      />
      {merged === null ? null : (
        <Row
          title="Which you took"
          first={<Became path={one} merged={merged} />}
          second={<Became path={two} merged={merged} />}
        />
      )}
    </PathTable>
  );
}
