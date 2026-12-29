// Which step changed files between which two moments of a run, read from its events alone. Two steps
// that write never work at the same time, so what is different between them is the work of one.
import type { Step } from "@combraton/drawing";
import type { CommandFiles, FilePoint, NumberedRunEvent, RunEvent } from "@combraton/runner";

import type { RunRecord } from "./records.ts";
import { withTaken } from "./run-past.ts";

/** One round of a step that may change files: of an agent that is allowed to, or of a command. */
export interface FileWork {
  readonly stepId: string;
  readonly round: number;
  /** The files before it. `null` in an old run, and for a step that was taken over. */
  readonly from: FilePoint | null;
  /** The files before what came next. "now" when nothing did. */
  readonly to: FilePoint | "now";
  /** Every file that it changed, as it was saved. `null` when only the two moments can tell. */
  readonly names: readonly string[] | null;
  /** Whether it goes on at this moment. */
  readonly isOpen: boolean;
  /** The person's "Redo" put the files back to a moment before it. */
  readonly isUndone: boolean;
  /** It was done on the first path. */
  readonly isTaken: boolean;
}

/** All of them in the order of the run, and the files that a step which only reads works on now. */
export interface FileWorks {
  readonly works: readonly FileWork[];
  /** What such a step writes is put back at its end, so until then these are the files of the run. */
  readonly readsFrom: FilePoint | null;
}

const unknown = {
  from: null,
  to: "now",
  names: null,
  isOpen: false,
  isUndone: false,
  isTaken: false,
} as const;

const mayWrite = (step: Step | undefined) =>
  step?.kind === "check" || (step?.kind === "agent" && step.files === "changes");

/** The names that a command left changed, unless there were too many to save them all. */
const namesOf = (files: CommandFiles | undefined) => {
  if (files === undefined) return null;
  const { changed, added } = files;
  const paths = [...changed.paths, ...added.paths];
  return paths.length === changed.count + added.count ? paths : null;
};

/** Another step starts with these files, so the last work ended with them. */
const closeLast = (works: readonly FileWork[], point: FilePoint): readonly FileWork[] =>
  works.map((work, at) =>
    at === works.length - 1 && work.to === "now" ? { ...work, to: point, isOpen: false } : work,
  );

/** Puts a work that begins behind the others. */
const begin = (works: readonly FileWork[], next: FileWork): readonly FileWork[] => {
  const { from } = next;
  if (from === null) return [...works, next];
  const before = closeLast(works, from);
  // The same files as once before: they were put back, or the app was started again meanwhile.
  const first = works.findIndex((work) => !work.isUndone && work.from?.ref === from.ref);
  if (first === -1) return [...before, next];
  const isSame = (work: FileWork) => work.stepId === next.stepId && work.round === next.round;
  const back = before.map((work, at) => (at < first ? work : { ...work, isUndone: true }));
  return [...back.filter((work) => !isSame(work)), next];
};

type Start = Extract<RunEvent, { readonly type: "stepStarting" | "stepStarted" }>;

/** The works of a run, those of the first path before its own. */
export function fileWorks(run: RunRecord, events: readonly NumberedRunEvent[]): FileWorks {
  let works: readonly FileWork[] = [];
  // The first of several that read at once began with the files that all of them leave behind.
  const reading = new Map<string, FilePoint>();
  const isWriter = (stepId: string) =>
    mayWrite(run.plan.workflow.steps.find(({ id }) => id === stepId));

  const start = ({ stepId, round, filesBefore: from }: Start) => {
    if (isWriter(stepId)) {
      works = begin(works, { ...unknown, stepId, round, from, isOpen: true });
    } else if (from !== null) {
      works = closeLast(works, from);
      reading.set(stepId, reading.get(stepId) ?? from);
    }
  };
  const end = (
    { stepId, round }: { readonly stepId: string; readonly round: number },
    how: Pick<FileWork, "names" | "isTaken">,
  ) => {
    reading.delete(stepId);
    if (!isWriter(stepId)) return;
    const at = works.findLastIndex((work) => work.stepId === stepId && work.round === round);
    const known = works[at];
    works =
      known === undefined
        ? [...works, { ...unknown, stepId, round, ...how }]
        : works.with(at, { ...known, names: how.names, isOpen: false });
  };

  for (const { number, event } of withTaken(run, events)) {
    const isTaken = number < 1;
    if (event.type === "stepStarting" || event.type === "stepStarted") start(event);
    else if (event.type === "stepEnded") end(event, { names: event.end.changedFiles, isTaken });
    else if (event.type === "checkEnded") end(event, { names: namesOf(event.files), isTaken });
    else if (event.type === "paused" || event.type === "finished" || event.type === "ended") {
      reading.clear();
      works = works.map((work) => (work.isOpen ? { ...work, isOpen: false } : work));
    }
  }
  return { works, readsFrom: reading.values().next().value ?? null };
}
