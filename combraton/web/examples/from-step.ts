// A run that began from a step of an older one, so its first steps are taken over from that.
import type { RunView } from "@combraton/drawing/views";

import type { Answers, Lane } from "./lane.ts";
import { results } from "./results.ts";
import { minute, runAt, step, work } from "./story.ts";
import { inList, placesIn } from "./told-of-runs.ts";

const taken = ["read", "errors", "plan", "window"] as const;
const oldId = "from-step-run-4";

const now = work("from-step", {
  runs: [
    {
      ...runAt("“Build the retry queue” is working", [
        ...taken.map((id) => step(id, "done", { reused: true })),
        step("build", "working", { doing: "Reading src/notify/send.ts" }),
      ]),
      runId: "run-5",
      begunFrom: { runId: oldId, number: 4, stepId: "build" },
    },
  ],
});

const old: RunView = {
  ...runAt("Finished. “Notification tests” passed.", [], { state: "done", endedAt: minute(31) }),
  runId: oldId,
  workId: "from-step",
  startedAt: "2026-12-24T09:00:00.000Z",
};

/** The example of a run from a step. */
export const fromStep: Lane = {
  works: [now],
  pages: {},
  answers: {
    "from-step": {
      ...results.answers["result"],
      listRuns: () =>
        Promise.resolve({
          runs: [
            { ...inList(now.runs, 5), from: { runId: oldId, number: 4, stepId: "build" } },
            inList([old], 4),
          ],
        }),
      showRun: ({ runId }) => Promise.resolve({ runs: runId === oldId ? [old] : [] }),
      startPlaces: () => Promise.resolve(placesIn(now, old, 6)),
    } satisfies Answers,
  },
};
