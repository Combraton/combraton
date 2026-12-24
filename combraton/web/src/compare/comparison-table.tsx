// Both paths in the same rows: what was tried, what is proved, and what each choice leaves out.
import type { Comparison, PathName } from "@combraton/drawing/views";

import type { WorkPlace } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { StateWord, workLook } from "../parts/state-word.tsx";
import type { Merged } from "../receipt/take-notes.tsx";
import { TakePath } from "../receipt/take-path.tsx";
import { branchWords, costWords, counted, isOver, pathNames, timeWords } from "../receipt/words.ts";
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

function Head({
  path,
  onPlace,
}: {
  readonly path: Path;
  readonly onPlace: (place: Partial<WorkPlace>) => void;
}) {
  const { run } = path;
  const name = pathNames[run.path];
  return (
    <div className="flex flex-col items-start gap-1">
      <span className="flex flex-wrap items-center gap-2">
        <span className="text-base font-semibold">{name}</span>
        <StateWord {...workLook(run.state)} />
      </span>
      <span className="text-muted-foreground">{run.now}</span>
      <span className="flex flex-wrap gap-1">
        {run.requests.length > 0 ? (
          <Button size="small" onClick={() => onPlace({ page: "needsYou", runId: run.runId })}>
            Answer what waits
          </Button>
        ) : null}
        <Button look="quiet" size="small" onClick={() => onPlace({ runId: run.runId })}>
          Open the drawing<span className="sr-only"> of the {run.path} path</span>
        </Button>
      </span>
    </div>
  );
}

function Tried({ path }: { readonly path: Path }) {
  const { branchedFrom, workflow } = path.run;
  return (
    <div className="flex flex-col gap-1">
      <p>{path.summary.approach}</p>
      {branchedFrom ? (
        <p className="text-muted-foreground">{branchWords(branchedFrom, workflow)}</p>
      ) : null}
    </div>
  );
}

const code = "font-mono text-xs font-normal break-all text-muted-foreground";

function Outcome({ cell, shared }: { readonly cell: CheckCell | null; readonly shared: boolean }) {
  if (cell === null) return <p className="text-muted-foreground">This path has no such check.</p>;
  return (
    <div className="flex flex-col gap-0.5">
      <StateWord {...cell.look} />
      {shared ? null : <code className={code}>{cell.command}</code>}
      <span>{cell.line}</span>
    </div>
  );
}

function checkRow({ stepId, name, cells }: CheckRow) {
  const commands = [...new Set(cells.flatMap((cell) => (cell ? [cell.command] : [])))];
  const shared = commands.length === 1;
  const title = (
    <>
      <span className="block">{name}</span>
      {shared ? <code className={code}>{commands[0]}</code> : null}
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
  if (items.length === 0) return <p className="text-muted-foreground">Nothing that we know of.</p>;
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
      <li>{timeWords(milliseconds)}</li>
      <li>Cost: {costWords(path.receipt)}</li>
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
  const { run, receipt } = path;
  if (merged === run.path) return <p className="font-medium">You took this path.</p>;
  if (merged !== null)
    return <p className="text-muted-foreground">Not taken. It stays readable.</p>;
  return (
    <TakePath
      key={run.runId}
      run={run}
      receipt={receipt}
      paths={2}
      onTaken={(result) => onTaken(result, run.path)}
    />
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
  const soFar = paths.every(({ run }) => isOver(run)) ? "" : ", so far";
  return (
    <PathTable
      caption="The two paths, compared"
      first={<Head path={one} onPlace={onPlace} />}
      second={<Head path={two} onPlace={onPlace} />}
    >
      <Row title="What it tried" first={<Tried path={one} />} second={<Tried path={two} />} />
      {checkRows(paths).map(checkRow)}
      <Row
        title={`Not proved${soFar}`}
        first={<NotProved path={one} other={two} />}
        second={<NotProved path={two} other={one} />}
      />
      <Row
        title={`If you take it, you leave out${soFar}`}
        first={<List items={leftOut(paths, files, "first")} />}
        second={<List items={leftOut(paths, files, "second")} />}
      />
      <Row title="On the way" first={<Along path={one} />} second={<Along path={two} />} />
      <Row title="Size, time, cost" first={<Size path={one} />} second={<Size path={two} />} />
      <Row
        title={<span className="sr-only">Choose</span>}
        first={<Choose path={one} merged={merged} onTaken={onTaken} />}
        second={<Choose path={two} merged={merged} onTaken={onTaken} />}
      />
    </PathTable>
  );
}
