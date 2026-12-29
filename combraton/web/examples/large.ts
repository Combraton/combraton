// Runs of drawings that are larger than their place. Twelve steps are the most that the checker takes.
// The screens do not count on that, so one of them has twenty.
import type { Step, Workflow } from "@combraton/drawing";
import type { StepState } from "@combraton/drawing/views";

import type { Lane } from "./lane.ts";
import { minute, runAt, step, work } from "./story.ts";

/** One row of a drawing: the names of its steps. A name with a "$" is a command. */
type Row = readonly string[];

const start: readonly Row[] = [
  ["Read the payment code", "Read the new service"],
  ["Plan the move"],
  ["Write the connection"],
  ["$Run the connection tests"],
  ["Move the card payments", "Move the transfers"],
  ["Move the refunds"],
  ["$Run the payment tests"],
];
const end: readonly Row[] = [
  ["Look at the money paths"],
  ["Move the receipts"],
  ["Decide what happens"],
];
const between: readonly Row[] = [
  ["Write down the old rules"],
  ["Map the old fields"],
  ["Prepare the test shop"],
  ["Copy the settings"],
];
const after: readonly Row[] = [
  ["Move the monthly reports"],
  ["$Run the report tests"],
  ["Clean up the old code"],
  ["Write the release notes"],
];

function stepsOf(rows: readonly Row[]): readonly Step[] {
  let before: readonly string[] = [];
  return rows.flatMap((row, at) => {
    const steps = row.map((name, place): Step => {
      const id = `step-${at + 1}-${place + 1}`;
      if (name.startsWith("$")) {
        return { kind: "check", id, name: name.slice(1), command: "npm test", after: [...before] };
      }
      return {
        kind: "agent",
        id,
        name,
        agent: (at + place) % 2 === 0 ? "claude" : "codex",
        files: "reads",
        brief: `${name} and nothing else.`,
        gives: "what was done",
        after: [...before],
      };
    });
    before = steps.map(({ id }) => id);
    return steps;
  });
}

const drawingOf = (rows: readonly Row[]): Workflow => ({
  format: "combraton.workflow/1",
  name: "Move the shop to the new payment service",
  summary: "The shop takes payments through the new service, and no payment is lost.",
  useWhen: "A shop changes its payment service.",
  blanks: [],
  steps: [...stepsOf(rows)],
  loops: [],
});

/** Everything before the two agents that work side by side is done, and everything after them waits. */
function running(workId: string, rows: readonly Row[]) {
  const workflow = drawingOf(rows);
  const first = workflow.steps.findIndex(({ name }) => name === "Move the card payments");
  const stateAt = (at: number): StepState =>
    at < first ? "done" : at < first + 2 ? "working" : "waiting";
  const steps = workflow.steps.map(({ id, kind }, at) =>
    step(id, stateAt(at), {
      proved: kind === "check" && at < first,
      startedAt: at < first + 2 ? minute(at * 2) : null,
      endedAt: at < first ? minute(at * 2 + 1) : null,
    }),
  );
  const run = runAt("Claude Code and Codex work.", [], { workflow, steps, loops: [] });
  return work(workId, { workflow, title: workflow.name, runs: [run] });
}

/** Two runs that do not fit on the screen, with twelve and with twenty steps. */
export const large: Lane = {
  works: [
    running("large-run", [...start, ...end]),
    running("large-twenty", [
      ...start.slice(0, 3),
      ...between,
      ...start.slice(3),
      ...after,
      ...end,
    ]),
  ],
  pages: {},
  answers: {},
};
