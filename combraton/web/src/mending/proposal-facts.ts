// What stands under the steps of a proposal: all that changes, what it adds, and what comes after "Apply".
import { capital, keysHidden, listed, quoted, thePath } from "@combraton/drawing";
import type { PressOfProposal, RunView, WorkView } from "@combraton/drawing/views";

import type { Command } from "../bars/read-commands.ts";
import { counted } from "../receipt/words.ts";
import type { Way } from "./use-proposal.ts";

/** A few lines with a word in front of them. */
export interface Fact {
  readonly label: string;
  readonly lines: readonly string[];
  /** The place of each line, where all of them have to be seen before the press. */
  readonly idOf?: (at: number) => string;
}

/** What has to be seen before the press gets its place on the page by these. */
export const placeIds = {
  notice: (at: number) => `notice ${at}`,
  change: (at: number) => `change ${at}`,
  command: (stepId: string) => `command ${stepId}`,
  instruction: (stepId: string, what: "brief" | "gives") => `${what} ${stepId}`,
  again: (at: number) => `again ${at}`,
  goesOn: (at: number) => `goesOn ${at}`,
};

const nameIn = ({ after }: PressOfProposal, id: string) =>
  quoted(keysHidden(after.steps.find((step) => step.id === id)?.name ?? id));

// Steps that have begun already and can work once more.
function worksAgain(can: PressOfProposal): readonly string[] {
  const { canRepeat } = can;
  if (canRepeat.length === 0) return [];
  const names = listed(canRepeat.map((id) => nameIn(can, id)));
  const [has, it] = canRepeat.length === 1 ? ["has", "it"] : ["have", "them"];
  return [`${names} ${has} begun already. A new loop can make ${it} work again.`];
}

// Work begins again that nobody expects any more, so its steps have their names.
function goesOnAfterEnd(can: PressOfProposal): readonly string[] {
  const { on, toRun } = can;
  if (on !== "afterEnd") return [];
  const names = listed(toRun.map((id) => nameIn(can, id)));
  return [
    "The run was over, and it goes on from there.",
    ...(toRun.length === 0 ? [] : [`These work then: ${names}.`]),
  ];
}

/** All that changes, without what stands word for word among the notices above it. */
export const inAll = ({ changes, notice }: Pick<PressOfProposal, "changes" | "notice">) =>
  changes.filter((change) => !notice.some(({ text }) => text === change));

/**
 * All that the person has to see before "Apply" works, in the order in which it stands there. Nothing
 * that the server sends is left out: a text without a place on the page keeps "Apply" from working.
 */
export function toReadIn(can: PressOfProposal): readonly Command[] {
  const order = can.after.steps.map(({ id }) => id);
  const ofSteps = [
    ...can.commands.map(({ stepId, command }) => ({
      of: stepId,
      stepId: placeIds.command(stepId),
      text: command,
    })),
    ...can.instructions.map(({ stepId, what, text }) => ({
      of: stepId,
      stepId: placeIds.instruction(stepId, what),
      text,
    })),
  ].toSorted((one, other) => order.indexOf(one.of) - order.indexOf(other.of));
  return (
    [
      ...can.notice.map(({ text }, at) => ({ stepId: placeIds.notice(at), text })),
      ...ofSteps.map(({ stepId, text }) => ({ stepId, text })),
      ...inAll(can).map((text, at) => ({ stepId: placeIds.change(at), text })),
      ...worksAgain(can).map((text, at) => ({ stepId: placeIds.again(at), text })),
      ...goesOnAfterEnd(can).map((text, at) => ({ stepId: placeIds.goesOn(at), text })),
    ]
      // Where a text was taken away there is nothing to read, and the box says "Nothing."
      .filter(({ text }) => text.trim() !== "")
  );
}

function adds({ before, after, commands, instructions }: PressOfProposal): readonly string[] {
  const isNew = ({ id }: { readonly id: string }) => !before.steps.some((step) => step.id === id);
  const agents = after.steps.filter((step) => "agent" in step && isNew(step)).length;
  const all = [
    ...(agents === 0 ? [] : [counted(agents, "agent step")]),
    ...(commands.length === 0 ? [] : [`${counted(commands.length, "command")} to read`]),
    ...(instructions.length === 0 ? [] : [`${counted(instructions.length, "text")} for agents`]),
  ];
  return all.length === 0 ? [] : [listed(all)];
}

// What the press begins, and what it does not. A paused run stays paused.
function afterPress(can: PressOfProposal, run: RunView | null): readonly string[] {
  const { on, toRun } = can;
  const count = toRun.length;
  const come =
    count === 0 ? [] : [`${counted(count, "step")} ${count === 1 ? "is" : "are"} still to come.`];
  switch (on) {
    case "draft":
      return ["It starts nothing, and Undo takes it back."];
    case "nextRun":
      return ["It starts nothing. Press “Run it again” when you want a run with it."];
    case "afterEnd":
      return goesOnAfterEnd(can);
    case "run":
      return run?.state === "paused"
        ? ["The run stays paused until you press Continue.", ...come]
        : ["The run goes on with it.", ...come];
  }
}

function runsAgain(can: PressOfProposal): Omit<Fact, "label"> {
  const lines = worksAgain(can);
  if (lines.length > 0) return { lines, idOf: placeIds.again };
  const isNoRun = can.on === "draft" || can.on === "nextRun";
  return { lines: isNoRun ? [] : ["Nothing. No step that has begun is touched."] };
}

/** The facts of a press. `work` says which run it is for, when there are two. Empty ones are left out. */
export function factsOf(
  can: PressOfProposal,
  work: WorkView,
  { runId, way }: { readonly runId: string | null; readonly way: Way },
): readonly Fact[] {
  const run = work.runs.find((one) => one.runId === runId) ?? null;
  const mustFix = can.stillWrong.filter(({ level }) => level === "mustFix");
  const all: readonly Fact[] = [
    { label: "For", lines: run && work.runs.length > 1 ? [capital(thePath[run.path])] : [] },
    { label: "Adds", lines: adds(can) },
    { label: "Mends", lines: can.mends.map(({ text }) => text) },
    { label: "Still broken", lines: mustFix.map(({ text }) => text) },
    { label: "Runs again", ...runsAgain(can) },
    {
      label: way === "apply" ? "After Apply" : "After that",
      lines: afterPress(can, run),
      ...(can.on === "afterEnd" && { idOf: placeIds.goesOn }),
    },
  ];
  return all
    .filter(({ lines }) => lines.length > 0)
    .map((fact) => ({ ...fact, lines: [...new Set(fact.lines)] }));
}
