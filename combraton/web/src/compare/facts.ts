// What the comparison may say about two paths. Only facts, and never which one is better.
import { showSigns } from "@combraton/drawing";
import type { Comparison, PathName, Receipt, RunView } from "@combraton/drawing/views";

import type { StateLook } from "../parts/state-word.tsx";
import { capital, counted, isOver, thePath } from "../receipt/words.ts";

/** One path with all that the comparison knows of it. */
export interface Path {
  readonly run: RunView;
  readonly summary: Comparison["paths"][number];
  readonly receipt: Receipt;
}

/** The first path and the second. */
export type Paths = readonly [Path, Path];

/** How one check came out on one path. `passed` is the only green one. */
export interface CheckCell {
  readonly passed: boolean;
  /**
   * "stale": the command ran, and what it saw is not proof of what is there now.
   * "notRun": it did not run on this path's files.
   */
  readonly result: "passed" | "notPassed" | "stale" | "notRun";
  readonly command: string;
  readonly look: StateLook;
  readonly line: string;
}

/** The check of one step on both paths. `null` means that the path has no such step. */
export interface CheckRow {
  readonly stepId: string;
  readonly name: string;
  readonly cells: readonly [CheckCell | null, CheckCell | null];
}

const quiet = (word: string): StateLook => ({ word, tone: "quiet" });

type Outcome = Omit<CheckCell, "command">;

// The server says what is proved, and its line says why something is not.
function outcome(run: RunView, stepId: string): Outcome {
  const view = run.steps.find((one) => one.stepId === stepId);
  const not = (result: CheckCell["result"], look: StateLook, line = view?.line ?? ""): Outcome => ({
    passed: false,
    result,
    look,
    line,
  });
  if (view?.reused) return not("notRun", quiet("Not run here"));
  if (view?.state === "done" && view.proved) {
    const look = { word: "Passed", tone: "proved" } as const;
    return { passed: true, result: "passed", look, line: view.line };
  }
  if (view?.state === "done") return not("stale", quiet("Not proved"));
  if (view?.state === "failed") return not("notPassed", { word: "Failed", tone: "failed" });
  if (view?.state === "stopped") return not("notPassed", quiet("Stopped"));
  if (view?.state === "working" || view?.state === "needsYou") {
    return not("notRun", { word: "Running", tone: "working" });
  }
  return not("notRun", quiet(isOver(run) ? "Did not run" : "Not run yet"), "");
}

function cellOf(run: RunView, stepId: string): CheckCell | null {
  const step = run.workflow.steps.find((one) => one.id === stepId);
  return step?.kind === "check" ? { command: step.command, ...outcome(run, stepId) } : null;
}

/** Every check of either path, one row each, so that the eye finds the difference. */
export function checkRows([first, second]: Paths): readonly CheckRow[] {
  const steps = [...first.run.workflow.steps, ...second.run.workflow.steps];
  const checks = new Map(
    steps.flatMap((step) => (step.kind === "check" ? [[step.id, step.name] as const] : [])),
  );
  return [...checks].map(([stepId, name]) => ({
    stepId,
    name,
    cells: [cellOf(first.run, stepId), cellOf(second.run, stepId)],
  }));
}

type File = Comparison["files"][number];

/** The changed files by how the two paths differ in them. */
export interface FileGroups {
  readonly different: readonly File[];
  readonly onlyFirst: readonly File[];
  readonly onlySecond: readonly File[];
  readonly same: readonly File[];
  /** Both changed it and one of them cannot be read, so nobody can say whether they are alike. */
  readonly unknown: readonly File[];
}

function groupOf({ first, second }: File): keyof FileGroups {
  if (second === null) return "onlyFirst";
  if (first === null) return "onlySecond";
  if (first.how !== second.how) return "different";
  if (first.how === "removed") return "same";
  if (first.patch === null || second.patch === null) return "unknown";
  return first.patch === second.patch ? "same" : "different";
}

/** Sorts the files. A side of a file is `null` when its path left the file alone. */
export function fileGroups(files: Comparison["files"]): FileGroups {
  const of = (group: keyof FileGroups) => files.filter((file) => groupOf(file) === group);
  return {
    different: of("different"),
    onlyFirst: of("onlyFirst"),
    onlySecond: of("onlySecond"),
    same: of("same"),
    unknown: of("unknown"),
  };
}

/** What a person gives up by taking one path: the other's changes and its proofs. */
export function leftOut(
  paths: Paths,
  files: Comparison["files"],
  taking: PathName,
): readonly string[] {
  const side = taking === "first" ? 0 : 1;
  const other = side === 0 ? 1 : 0;
  const theOther = thePath[paths[other].run.path];
  const whose = `${capital(theOther)}'s`;
  const groups = fileGroups(files);
  // A few files are named. Many would fill the screen, and they are all listed further down.
  const names = (list: readonly File[]) =>
    list.length > 3
      ? counted(list.length, "file")
      : list.map(({ path }) => showSigns(path)).join(", ");
  const only = taking === "first" ? groups.onlySecond : groups.onlyFirst;
  const proofs = checkRows(paths).filter(
    ({ cells }) => cells[other]?.passed && !cells[side]?.passed,
  );
  const { different, unknown } = groups;
  const items = [
    ...(only.length === 0 ? [] : [`${whose} changes to ${names(only)}`]),
    ...(different.length === 0 ? [] : [`${whose} version of ${names(different)}`]),
    ...(unknown.length === 0
      ? []
      : [`${whose} version of ${names(unknown)}, which cannot be compared`]),
    ...proofs.map(({ name }) => `The proof that “${name}” passed`),
  ];
  if (items.length > 0) return items;
  return [`Nothing: ${theOther} has no change or proof that this one lacks`];
}
