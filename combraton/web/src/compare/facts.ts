// What the comparison may say about two paths. Only facts, and never which one is better.
import type { Comparison, PathName, Receipt, RunView } from "@combraton/drawing/views";

import type { StateLook } from "../parts/state-word.tsx";
import { counted, isOver, thePath } from "../receipt/words.ts";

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
  /** The second path has the result of the first. The command did not run on its files. */
  readonly takenOver: boolean;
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
const takenOverWords =
  "Its result was taken over from the first path. The command did not run on these files.";

type Outcome = Pick<CheckCell, "passed" | "takenOver" | "look" | "line">;

function outcome(run: RunView, stepId: string): Outcome {
  const view = run.steps.find((one) => one.stepId === stepId);
  const not = (look: StateLook, line = view?.line ?? ""): Outcome => ({
    passed: false,
    takenOver: false,
    look,
    line,
  });
  if (view?.reused) return { ...not(quiet("Not run here"), takenOverWords), takenOver: true };
  if (view?.state === "done" && view.proved) {
    const look = { word: "Passed", tone: "proved" } as const;
    return { passed: true, takenOver: false, look, line: view.line };
  }
  if (view?.state === "failed") return not({ word: "Failed", tone: "failed" });
  if (view?.state === "working" || view?.state === "needsYou") {
    return not({ word: "Running", tone: "working" });
  }
  if (view?.state === "stopped") return not(quiet("Stopped"));
  if (view?.state === "done") return not(quiet("Not proved"));
  return not(quiet(isOver(run) ? "Did not run" : "Not run yet"), "");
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

/** The changed files by how the two paths differ in them. */
export interface FileGroups {
  readonly different: readonly Comparison["files"][number][];
  readonly onlyFirst: readonly Comparison["files"][number][];
  readonly onlySecond: readonly Comparison["files"][number][];
  readonly same: readonly Comparison["files"][number][];
  /** Changed, but neither difference is text, so nobody can say whether they are alike. */
  readonly unknown: readonly Comparison["files"][number][];
}

/** Sorts the files. A patch is `null` when its path left the file alone. */
export function fileGroups(files: Comparison["files"]): FileGroups {
  return {
    different: files.filter(({ first, second }) => first && second && first.patch !== second.patch),
    onlyFirst: files.filter(({ first, second }) => first !== null && second === null),
    onlySecond: files.filter(({ first, second }) => first === null && second !== null),
    same: files.filter(({ first, second }) => first && second && first.patch === second.patch),
    unknown: files.filter(({ first, second }) => first === null && second === null),
  };
}

const unfinishedWords = {
  running: "is still working",
  needsYou: "waits for you",
  paused: "is paused",
  done: null,
  ended: null,
};

function proofWords(paths: Paths): string {
  const rows = checkRows(paths);
  if (rows.length === 0) return "Neither path has a check";
  const passedOn = (side: 0 | 1) =>
    rows.filter((row) => row.cells[side]?.passed).map((row) => row.name);
  const first = passedOn(0);
  const second = passedOn(1);
  const all = (passed: readonly string[]) => passed.length === rows.length;
  const what = rows.length === 1 ? `"${rows[0]?.name}"` : "every check";
  // Not having run is not having failed.
  if (rows.every((row) => row.cells[1]?.takenOver)) {
    const word = rows.length === 1 ? what : "The checks";
    return `${word} ran only on the first path`;
  }
  if (all(first) && all(second)) return `Both paths passed ${what}`;
  if (all(first)) return `Only the first path passed ${what}`;
  if (all(second)) return `Only the second path passed ${what}`;
  if (first.length + second.length === 0) return "No command passed on either path";
  return "Neither path passed every check";
}

function changeWords(files: Comparison["files"]): string {
  const { different, onlyFirst, onlySecond, same, unknown } = fileGroups(files);
  const apart = different.length + onlyFirst.length + onlySecond.length;
  if (files.length === 0) return "neither changed a file";
  if (apart > 0) return `their changes differ in ${apart} of ${counted(files.length, "file")}`;
  if (unknown.length === 0 && same.length > 0) return "their changes are the same";
  return `${counted(unknown.length, "changed file")} cannot be compared`;
}

/** The one sentence on top: what each path proved and how far apart their changes are. */
export function sentence(paths: Paths, files: Comparison["files"]): string {
  for (const { run } of [paths[1], paths[0]]) {
    const words = unfinishedWords[run.state];
    if (words === null) continue;
    const which = thePath[run.path].replace("the", "The");
    return `${which} ${words}, so this is not yet the whole comparison.`;
  }
  return `${proofWords(paths)}, and ${changeWords(files)}.`;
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
  const groups = fileGroups(files);
  // A few files are named. Many would fill the screen, and they are all listed further down.
  const names = (list: FileGroups["same"]) =>
    list.length > 3 ? counted(list.length, "file") : list.map(({ path }) => path).join(", ");
  const only = taking === "first" ? groups.onlySecond : groups.onlyFirst;
  const proofs = checkRows(paths).filter(
    ({ cells }) => cells[other]?.passed && !cells[side]?.passed,
  );
  const items = [
    ...(only.length === 0 ? [] : [`${capital(theOther)}'s changes to ${names(only)}`]),
    ...(groups.different.length === 0
      ? []
      : [`${capital(theOther)}'s version of ${names(groups.different)}`]),
    ...proofs.map(({ name }) => `The proof that "${name}" passed`),
  ];
  if (items.length > 0) return items;
  return groups.unknown.length > 0
    ? [`Nothing that can be read here: compare ${names(groups.unknown)} yourself`]
    : [`Nothing: ${theOther} has no change or proof that this one lacks`];
}

const capital = (words: string) => `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
