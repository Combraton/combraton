// Both paths in the same rows: what was tried, what is proved, and what each choice leaves out.
import { commandLimit, showCommand, timeLine } from "@combraton/drawing";
import type { Comparison, PathName, RunView } from "@combraton/drawing/views";

import type { WorkPlace } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { StateWord, workLook } from "../parts/state-word.tsx";
import type { Merged } from "../receipt/take-notes.tsx";
import { TakePath } from "../receipt/take-path.tsx";
import { branchWords, costWords, counted, isOver, pathNames } from "../receipt/words.ts";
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
      <span className="text-base font-semibold">{pathNames[run.path]}</span>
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
          aria-label={`Open the drawing of the ${run.path} path`}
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
const code =
  "block font-mono text-xs font-normal break-all whitespace-pre-wrap text-muted-foreground";

function Outcome({ cell, shared }: { readonly cell: CheckCell | null; readonly shared: boolean }) {
  if (cell === null) return <p className="text-muted-foreground">This path has no such check.</p>;
  return (
    <div className="flex flex-col gap-0.5">
      <StateWord {...cell.look} />
      {shared ? null : <code className={code}>{showCommand(cell.command)}</code>}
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
      {shared ? <code className={code}>{showCommand(commands[0] ?? "")}</code> : null}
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

// What only this path has to own up to comes first. What both have is said to be on both.
function NotProved({ path, other }: { readonly path: Path; readonly other: Path }) {
  const items = path.receipt.notProved;
  const onBoth = items.filter((item) => other.receipt.notProved.includes(item));
  const own = items.filter((item) => !onBoth.includes(item));
  const isProved = path.receipt.proved.length > 0;
  if (items.length === 0 && !isProved) {
    return <p className="text-muted-foreground">No command checked this work.</p>;
  }
  return (
    <ul className="flex flex-col gap-1">
      {own.map((item) => (
        <li key={item}>{item}</li>
      ))}
      {onBoth.map((item) => (
        <li key={item} className="text-muted-foreground">
          {item} (on both paths)
        </li>
      ))}
      {isProved ? <li className="text-muted-foreground">{commandLimit}</li> : null}
    </ul>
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

// After a merge there is nothing left to take: each column says what became of its path.
function Choose({
  path,
  merged,
  onTaken,
}: {
  readonly path: Path;
  readonly merged: PathName | null;
  readonly onTaken: (result: Merged, path: PathName) => void;
}) {
  const { run } = path;
  if (merged === run.path) return <p className="font-medium">You took this path.</p>;
  if (merged !== null)
    return <p className="text-muted-foreground">Not taken. It stays readable.</p>;
  return (
    <TakePath key={run.runId} run={run} paths={2} onTaken={(result) => onTaken(result, run.path)} />
  );
}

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

/** The comparison at a glance, with the choice under each path. */
export function ComparisonTable({
  paths,
  files,
  merged,
  onPlace,
  onTaken,
}: {
  readonly paths: Paths;
  readonly files: Comparison["files"];
  /** The path that is in the person's folder, or `null`. */
  readonly merged: PathName | null;
  readonly onPlace: (place: Partial<WorkPlace>) => void;
  readonly onTaken: (result: Merged, path: PathName) => void;
}) {
  const [one, two] = paths;
  return (
    <PathTable
      caption="The two paths, compared"
      first={<Head run={one.run} />}
      second={<Head run={two.run} />}
    >
      <Row
        title={<span className="sr-only">How it stands</span>}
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
      <Row
        title={<span className="sr-only">Choose</span>}
        first={<Choose path={one} merged={merged} onTaken={onTaken} />}
        second={<Choose path={two} merged={merged} onTaken={onTaken} />}
      />
    </PathTable>
  );
}
