// The runner reads the events of a run to know what comes next, and the server to draw the page. The
// rules that both need are compared here, over many made up runs.
import { builtInTemplates, type Workflow } from "@combraton/drawing";
import type { NumberedRunEvent } from "@combraton/runner";
import { loopKey, readHistory } from "@combraton/runner/testing";
import { expect, it } from "@effect/vitest";

import { happen } from "../src/happen.ts";
import { newProgress } from "../src/progress.ts";
import { runRecord, workflow as example } from "./examples.ts";
import { madeUpRun } from "./made-up-run.ts";

const RUNS_OF_EACH = 120;

/** What the runner and the page say after each event. */
function bothReaders(workflow: Workflow, events: readonly NumberedRunEvent[]) {
  const input = { ...runRecord().plan, folder: "", workflow };
  const progress = newProgress(workflow);
  const ids = workflow.steps.map(({ id }) => id);
  return events.map((one, index) => {
    happen(progress, one);
    const history = readHistory(input, events.slice(0, index + 1));
    const loops = workflow.loops.map((loop) => history.loopsUsed.get(loopKey(loop)) ?? 0);
    const isWayBack = one.event.type === "sentBack";
    // After a way back that the person chose, the runner counts every loop from the start.
    const byPerson = loops.every((times) => times === 0);
    return {
      runner: {
        loops,
        letThrough: ids.filter((id) => history.steps.get(id)?.letThrough),
        sentBackBy: isWayBack ? (byPerson ? "person" : "loop") : null,
      },
      page: {
        loops: workflow.loops.map((loop) => progress.timesBack.get(loop)),
        letThrough: ids.filter((id) => progress.letThrough.has(id)),
        sentBackBy: isWayBack ? (progress.sentBack?.loop ? "loop" : "person") : null,
      },
    };
  });
}

const drawings = [example, ...builtInTemplates.map(({ workflow }) => workflow)].filter(
  ({ loops }) => loops.length > 0,
);

it.each(drawings.map((one) => [one.name, one] as const))(
  "are read alike by the runner and the page: %s",
  (_, workflow) => {
    const met = new Set<string | null>();
    for (let seed = 1; seed <= RUNS_OF_EACH; seed += 1) {
      const events = madeUpRun(workflow, seed);
      for (const [index, { runner, page }] of bothReaders(workflow, events).entries()) {
        const before = events.slice(Math.max(0, index - 5), index + 1).map(({ event }) => event);
        expect(page, `run ${seed}, after ${JSON.stringify(before)}`).toEqual(runner);
        met.add(runner.sentBackBy);
        if (runner.letThrough.length > 0) met.add("let through");
      }
    }
    expect([...met]).toEqual(expect.arrayContaining(["person", "loop", "let through"]));
  },
);
