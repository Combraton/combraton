// "Changes": which files a run changed until now, live, with the lines of each.
import type { Workflow } from "@combraton/drawing";
import type { OpenWhere, RunFile, RunFiles, RunView } from "@combraton/drawing/views";
import { type ReactNode, useEffect } from "react";

import { useCalls } from "../calls.ts";
import type { WholeTabProps } from "../frame/whole-tabs.ts";
import { AgentMark } from "../parts/agent-mark.tsx";
import { Button } from "../parts/button.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { isOver } from "../receipt/words.ts";
import type { PictureQuestion } from "./changed-picture.tsx";
import { FileLines, type OpensAt } from "./file-lines.tsx";
import { belowWords, many, openedWords, placeWords } from "./file-words.ts";
import { type FilesHead, FilesView } from "./files-view.tsx";
import { useFollowed } from "./follower.ts";
import { OpenFolder } from "./open-in.tsx";
import { useKeptFiles, useRunFiles } from "./run-files.ts";

/** The number of files behind the name of the tab. Nothing while nobody knows, and at none. */
export function ChangesCount({ run }: { readonly run: RunView }) {
  const count = useRunFiles(run).value?.count ?? 0;
  if (count === 0) return null;
  return (
    <span className="text-xs font-medium text-muted-foreground tabular-nums">
      <span aria-hidden>{count}</span>
      <span className="sr-only">, {many(count, "file")}</span>
    </span>
  );
}

function Steps({
  workflow,
  ids,
}: {
  readonly workflow: Workflow;
  readonly ids: readonly string[];
}) {
  const steps = workflow.steps.filter(({ id }) => ids.includes(id));
  if (steps.length === 0) return "Step not known";
  return steps.map((step) => (
    <span key={step.id} className="flex min-w-0 items-center gap-1">
      {"agent" in step ? (
        <span className="flex shrink-0 *:size-3.5 [&_svg]:size-3.5!">
          <AgentMark agent={step.agent} named />
        </span>
      ) : null}
      <span className="min-w-0 wrap-anywhere">{step.name}</span>
    </span>
  ));
}

/** Where a file opens. After a merge that is the project, which has nothing outside of it. */
export function opensAt({ runId, place }: RunFiles, { path, how }: RunFile): OpensAt {
  if (place.folder === null || how === "removed") return "";
  return place.kind === "project" && path.startsWith("../")
    ? "It is outside of your project folder, so it does not open from here."
    : { kind: "run", runId };
}

function Lines({
  files,
  file,
  isGone,
}: {
  readonly files: RunFiles;
  readonly file: RunFile;
  readonly isGone: boolean;
}) {
  const { runId } = files;
  const { path, how, added, removed, changedAt } = file;
  const { runFilePicture } = useCalls();
  const of = useKeptFiles(runId).linesOf(path);
  // Its lines are asked for again only when this file is another one.
  const news = [isGone, how, added, removed, changedAt].join();
  const answered = useFollowed(of, news);
  const picture: PictureQuestion = {
    ask: (side) => runFilePicture({ runId, path, stepId: null, round: null, side }),
    news,
  };
  // A new file that left the list is not there any more, or has another name.
  const at = isGone && how === "added" ? "" : opensAt(files, file);
  return <FileLines answered={answered} opensAt={at} picture={picture} onAgain={of.again} />;
}

function Listed({
  run,
  paths,
  files,
  at,
  isAsking,
}: {
  readonly run: RunView;
  readonly paths: number;
  readonly files: RunFiles;
  readonly at: number;
  readonly isAsking: boolean;
}) {
  const { place, count, added, removed } = files;
  const where: OpenWhere = { kind: "run", runId: run.runId };
  const head: FilesHead = {
    count,
    added,
    removed,
    isOver: isOver(run),
    note: placeWords(place, { hasFiles: count > 0, paths }),
    button: place.folder === null ? null : <OpenFolder where={where} note={openedWords(place)} />,
  };
  return (
    <FilesView
      {...{ head, at, isAsking }}
      files={files.files}
      isNewestFirst
      empty={head.isOver ? "This run changed no files." : "Nothing changed yet."}
      below={belowWords({ count, shown: files.files.length }, place.kind)}
      open={useKeptFiles(run.runId).open}
      renderBy={({ steps }) => <Steps workflow={run.workflow} ids={steps} />}
      renderLines={(file, isGone) => <Lines {...{ files, file, isGone }} />}
    />
  );
}

function Changed({ run, paths }: { readonly run: RunView; readonly paths: number }) {
  const { value, problem, isAsking, at } = useRunFiles(run);
  const { list } = useKeptFiles(run.runId);
  // Opened again it asks once more: the person can have changed something themselves meanwhile.
  useEffect(() => {
    if (list.now().value !== null) list.again();
  }, [list]);
  const failed: ReactNode = problem ? (
    <div className="px-4.5 pt-3.5">
      <ProblemNote problem={problem}>
        <Button size="small" onClick={list.again}>
          Try again
        </Button>
      </ProblemNote>
    </div>
  ) : null;
  if (value === null) {
    return (
      failed ?? (
        <p role="status" className="px-4.5 pt-4 text-sm text-muted-foreground">
          Looking at the changed files…
        </p>
      )
    );
  }
  return (
    <>
      {failed}
      <Listed {...{ run, paths, at, isAsking }} files={value} />
    </>
  );
}

/** The changed files of the run on the screen. */
export function ChangesTab({ work, run }: WholeTabProps) {
  // Another path has its own files, and its own place in them.
  return run === null ? null : <Changed key={run.runId} run={run} paths={work.runs.length} />;
}
