// What nobody checked in a run, line by line, with who says so. A line without a source is not made.
import { agentNames, asSentence, keysHidden, oneLine } from "@combraton/drawing";
import type { RunResult, RunView } from "@combraton/drawing/views";

import { many } from "../files/file-words.ts";
import { shown, toldSource } from "./result-words.ts";

/** One thing that was not checked. */
export interface OpenPoint {
  /** In quotes when they are the words of an agent. */
  readonly words: string;
  /** Who says it, as a sentence. */
  readonly source: string;
}

type OfRun = Pick<RunView, "workflow" | "steps">;

// How the server begins a line that an agent wrote. The name of the step follows.
const byAgent = "Not checked in “";

// What agents wrote down as not checked, with the line that the server makes of the same words.
const written = ({ workflow, steps }: OfRun) =>
  workflow.steps.flatMap((step) => {
    if (!("agent" in step)) return [];
    const notes = steps.find(({ stepId }) => stepId === step.id)?.notChecked ?? [];
    return notes.map((note) => ({
      line: keysHidden(asSentence(`${byAgent}${step.name}”: ${oneLine(note)}`)),
      // The step can have another name by now than the one that the server wrote down.
      ending: keysHidden(asSentence(`”: ${oneLine(note)}`)),
      point: {
        words: `“${shown(note)}”`,
        source: `${agentNames[step.agent]} wrote this in “${shown(step.name)}”.`,
      },
    }));
  });

// The lines of the server that are not among the words of the agents. One that nobody knows stays.
function seenByApp(
  open: readonly string[],
  notes: ReturnType<typeof written>,
): readonly OpenPoint[] {
  const left = [...notes];
  // Each note stands for one line, so a line that is there twice is not lost.
  const isNew =
    (isSame: (note: (typeof left)[number], line: string) => boolean) => (line: string) => {
      const at = left.findIndex((note) => isSame(note, line));
      if (at !== -1) left.splice(at, 1);
      return at === -1;
    };
  // A run and a receipt can come from two versions, and only one of them with the keys hidden.
  return open
    .map(keysHidden)
    .filter(isNew((note, line) => note.line === line))
    .filter(isNew(({ ending }, line) => line.startsWith(byAgent) && line.endsWith(ending)))
    .map((line) => {
      const who = line.startsWith(byAgent) ? "An agent wrote" : "The app saw";
      return { words: shown(line), source: `${who} this in the run.` };
    });
}

/** The files outside of the project that agents told of, as one line, or `null` without any. */
export const outsidePoint = (
  { workflow }: OfRun,
  { files }: Pick<RunResult, "files">,
): OpenPoint | null =>
  files.length === 0
    ? null
    : {
        words: `${many(files.length, "file")} outside the project.`,
        source: toldSource(workflow, files),
      };

/** Everything that is open after a run: the words of agents first, then what the app saw. */
export function openPoints(run: OfRun, result: RunResult): readonly OpenPoint[] {
  const notes = written(run);
  const outside = outsidePoint(run, result);
  return [
    ...notes.map(({ point }) => point),
    ...seenByApp(result.open, notes),
    ...(outside === null ? [] : [outside]),
  ];
}
