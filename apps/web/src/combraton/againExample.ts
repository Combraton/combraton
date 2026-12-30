// The question "Run it again" of the example "result", with every start that reached the server.
import type { CallError, RunAgain } from "@combraton/drawing/views";
import { toldAgain } from "@combraton/web/examples/more-runs.ts";
import { page } from "vite-plus/test/browser";

import { liveExample } from "./liveExample";

/** The place of the question. */
export const again = { page: "again" } as const;

/** The panel with the question. */
export const question = page.getByRole("complementary", { name: "Run it again" });

/** Run in the question. */
export const run = question.getByRole("button", { name: "Run", exact: true });

/**
 * The work of the question. `told` and `changes` are what the server says of the last run. With `waits`
 * the server answers only after `start`, and `refuses` is its answer to the first press. `says` gives
 * the drawing another command, as somebody else would. The last run keeps its own one.
 */
export function aQuestion({
  told = {},
  changes,
  refuses,
  waits = false,
}: {
  readonly told?: Partial<RunAgain>;
  readonly changes?: RunAgain["last"]["paths"][number]["changes"];
  readonly refuses?: CallError;
  readonly waits?: boolean;
} = {}) {
  const began: object[] = [];
  let version = 1;
  let start = () => undefined as void;
  const mayStart = waits ? new Promise<void>((resolve) => (start = resolve)) : Promise.resolve();
  const live = liveExample("result", () => ({
    toRunAgain: async (input) => {
      const answer = { ...(await toldAgain()(input)), version, ...told };
      const paths = answer.last.paths.map((path) => (changes ? { ...path, changes } : path));
      return { ...answer, last: { ...answer.last, paths } };
    },
    runAgain: async (input) => {
      began.push(input);
      if (refuses && began.length === 1) throw refuses;
      await mayStart;
      return { runId: "run-5" };
    },
    saveProjectSetup: async () => ({}),
  }));
  const says = (command: string) => {
    version += 1;
    live.changeWork((work) => ({
      ...work,
      version,
      workflow: work.workflow && {
        ...work.workflow,
        steps: work.workflow.steps.map((step) =>
          step.kind === "check" ? { ...step, command } : step,
        ),
      },
    }));
  };
  return { began, live, says, start: () => start() };
}
