// What a run from a step does, takes over and leaves, in sentences that hold for this drawing.
import {
  capital,
  describeChanges,
  fillBlanks,
  listed,
  stepsAfter,
  type Workflow,
  keysHidden,
} from "@combraton/drawing";
import type { RunView, WorkView } from "@combraton/drawing/views";

import { counted } from "../receipt/words.ts";
import { stepName } from "../work/reading.ts";
import type { Note } from "./notes.ts";
import { type CanStart, chatStepOf } from "./start-words.ts";

/** The steps that can run: those that run anyway, and all that a loop can send the work back to. */
export function stepsThatCanRun(workflow: Workflow, again: readonly string[]): ReadonlySet<string> {
  const found = new Set(again);
  let before = -1;
  while (before !== found.size) {
    before = found.size;
    for (const { from, backTo } of workflow.loops) {
      if (!found.has(from)) continue;
      for (const id of [backTo, ...stepsAfter(workflow, backTo)]) found.add(id);
    }
  }
  return found;
}

/** What the question is about. */
interface FromStep {
  readonly work: WorkView;
  /** The drawing of now, with which the new run begins. */
  readonly workflow: Workflow;
  readonly place: CanStart;
  /** What the person knows the old run by, such as "run 4". */
  readonly source: string;
}

/** Where a run began in an older one. A new path of such a run began from its first path. */
export const begunOf = ({ path, begunFrom }: RunView) => (path === "first" ? begunFrom : undefined);

/** " unless “A” sends the work back to “B”", for steps that do not run again, or nothing. */
export function unlessWords(
  workflow: Workflow,
  again: readonly string[],
  kept: readonly string[],
): string {
  const can = stepsThatCanRun(workflow, again);
  const loops = workflow.loops.filter(({ from, backTo }) => can.has(from) && kept.includes(backTo));
  const back = [...new Set(loops.map(({ backTo }) => backTo))].map((to) => {
    const senders = loops.flatMap(({ from, backTo }) =>
      backTo === to ? [`“${stepName(workflow, from)}”`] : [],
    );
    return `${senders.join(" or ")} sends the work back to “${stepName(workflow, to)}”`;
  });
  return back.length === 0 ? "" : ` unless ${back.join(", or ")}`;
}

function takenLine({ work, workflow, place, source }: FromStep): string {
  const { kept, again } = place;
  const count = kept.filter((id) => id !== chatStepOf(work)).length;
  const [is, does] = count === 1 ? ["is", "does"] : ["are", "do"];
  const unless = unlessWords(workflow, again, kept);
  return `${counted(count, "step")} ${is} taken over from ${source}, and ${does} not run again${unless}`;
}

/** What will happen, line by line. */
export function fromStepLines(of: FromStep): readonly string[] {
  const { work, workflow, place, source } = of;
  const { stepId, kept, again } = place;
  const name = (id: string) => `“${stepName(workflow, id)}”`;
  const after = stepsAfter(workflow, stepId);
  const chat = chatStepOf(work);
  // Steps that come beside this one and have no result yet, such as one that was drawn since.
  const beside = again.filter((id) => id !== stepId && !after.has(id));
  return [
    after.size === 0 ? `${name(stepId)} runs` : `${name(stepId)} and all after it run`,
    ...(beside.length === 0
      ? []
      : [
          `${listed(beside.map(name))} ${beside.length === 1 ? "runs" : "run"} too, because ${source} has no result of ${beside.length === 1 ? "it" : "them"}`,
        ]),
    takenLine(of),
    ...(chat !== null && kept.includes(chat)
      ? [`Your chat, ${name(chat)}, is taken over too`]
      : []),
    `It works in its own new copy, with the files of ${source} from right before ${name(stepId)}`,
    `${capital(source)} and its result stay in the list`,
  ];
}

/** What to know before. `when` is the moment of its files, or empty where that says nothing. */
export function fromStepNotes(
  { work, workflow, place, source }: FromStep,
  { run, when }: { readonly run: RunView; readonly when: string },
): readonly Note[] {
  const { stepId, saidLater = [] } = place;
  // A run shows the step of a chat in its own way, so nothing is said there.
  const changes =
    chatStepOf(work) === null
      ? describeChanges(run.workflow, fillBlanks(workflow, work.values))
      : [];
  return [
    {
      title: `The new run does not know what you changed in your folder since ${source} began.`,
      ...(when === "" ? {} : { text: `Its files are from ${when.replace("Today", "today")}.` }),
    },
    {
      title: "Only one of the two can go into your folder.",
      text: `Once ${source} or the new run is merged, the other one cannot be merged any more.`,
    },
    ...(changes.length === 0
      ? []
      : [{ title: `The drawing is not the same as in ${source}.`, text: changes.join(" ") }]),
    ...(saidLater.length === 0
      ? []
      : [
          {
            title: `“${stepName(workflow, stepId)}” is told again what you said to it later.`,
            text: saidLater.map((said) => `“${keysHidden(said)}”`).join(" "),
          },
        ]),
  ];
}
