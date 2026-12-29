// What went wrong on a path, told only from what happened there.
import type { Step } from "@combraton/drawing";
import type { NumberedRunEvent, RunEvent } from "@combraton/runner";

import type { RunRecord } from "./records.ts";

const often = (count: number) => (count === 1 ? "once" : `${count} times`);

/** What an event means for its step, as the end of a sentence that begins with the step's name. */
const problemOf = (event: RunEvent, step: Step): string | null => {
  switch (event.type) {
    case "checkEnded":
      return event.exitCode === 0 || event.exitCode === null ? null : "failed";
    case "stepEnded":
      if (event.end.verdict === "sendBack") return "did not approve the work";
      if (event.end.outcome === "failed") return "did not finish its work";
      return event.end.outcome === "stopped" ? "was stopped" : null;
    case "agentRestarted":
      return "broke off and was started again";
    case "changesUndone":
      return "changed files that it may only read, and that was undone";
    case "paused":
      // A command has no other event that says it was stopped.
      if (step.kind !== "check") return null;
      if (event.why === "restarted") return "was cut off by a stop of the app";
      return event.why === "youStopped" || event.why === "runEnded" ? "was stopped" : null;
    default:
      return null;
  }
};

/** One sentence for each thing that went wrong with a step, and how often. */
export function wentWrong(
  { plan }: Pick<RunRecord, "plan">,
  events: readonly NumberedRunEvent[],
): readonly string[] {
  const counts = new Map<string, number>();
  for (const { event } of events) {
    const step =
      "stepId" in event ? plan.workflow.steps.find(({ id }) => id === event.stepId) : undefined;
    const problem = step ? problemOf(event, step) : null;
    if (!step || problem === null) continue;
    const about = `“${step.name}” ${problem}`;
    counts.set(about, (counts.get(about) ?? 0) + 1);
  }
  return [...counts].map(([about, count]) => `${about} ${often(count)}.`);
}
