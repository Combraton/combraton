// What a step was given, part by part, and a second path on which the person changed some of it.
import type { GivenChange, GivenPart, StepDetails } from "@combraton/drawing/views";

import { firstRun, secondRun } from "./compare-data.ts";
import type { Lane } from "./lane.ts";
import { dictated } from "./memory.ts";
import { pickupGoal, pickupWorkflow } from "./pickup.ts";
import { step, work } from "./story.ts";

const source = { workId: "memory", runId: null, stepId: null, chatId: null };

const memoryGiven: StepDetails["memoryGiven"] = [
  {
    memoryId: "memory-1",
    text: "All pickup messages go through src/notify/send.ts.",
    confirmed: true,
    maybeOutdated: true,
    kind: "finding",
    by: "claude",
    source: { workId: "done", runId: "done-run-1", stepId: "read", chatId: null },
  },
  {
    memoryId: "memory-2",
    text: "Use Postgres only. No second datastore.",
    confirmed: true,
    maybeOutdated: false,
    kind: "decision",
    by: "person",
    source,
  },
  {
    memoryId: "memory-4",
    text: "Write to customers in English and Hindi.",
    confirmed: false,
    maybeOutdated: false,
    quote: dictated,
    kind: "decision",
    by: "codex",
    source: { workId: "done", runId: "done-run-1", stepId: "plan", chatId: null },
  },
];

/** The steps before this one, in the order of the drawing, with what each handed on. */
function handOffsTo(stepId: string): readonly GivenPart[] {
  const { steps } = pickupWorkflow;
  const place = steps.findIndex(({ id }) => id === stepId);
  return steps
    .slice(0, Math.max(place, 0))
    .map(({ id }) => ({ part: "handOff", from: id, text: step(id, "done").line }));
}

const again: GivenPart = {
  part: "sentBack",
  from: "tests",
  text: "1 of 38 tests failed: the same message was sent twice.",
};

/** What a step of the story was given in one round: its message, the parts of it, and the notes. */
export function givenIn(stepId: string, round: number) {
  const found = pickupWorkflow.steps.find(({ id }) => id === stepId);
  const own = found?.kind === "agent" || found?.kind === "review" ? found.brief : null;
  const brief = own ?? "Fix the typo in the footer.";
  const parts: readonly GivenPart[] = [
    { part: "brief", text: brief },
    { part: "goal", text: pickupGoal },
    ...handOffsTo(stepId),
    ...(round > 1 ? [again] : []),
  ];
  return {
    brief: `# The goal of the whole work\n${pickupGoal}\n\n# Your step\n${brief}`,
    ...(own === null ? {} : { parts }),
    memoryGiven,
    memoryText:
      "What this project already knows:\n1. All pickup messages go through src/notify/send.ts.\n2. Use Postgres only.",
  };
}

const newBrief = "Build it on the parcel, with two columns. No new table.";
const leftOut = { memoryId: "memory-2", text: "Use Postgres only. No second datastore." };
const changes: readonly GivenChange[] = [
  { part: "brief", text: newBrief },
  { part: "handOff", stepId: "errors", text: null },
  { part: "memory", ...leftOut },
];

// What the changed step was given on the new path.
function changedDetails(runId: string): StepDetails {
  const { parts = [], ...first } = givenIn("build", 1);
  return {
    ...first,
    runId,
    stepId: "build",
    round: 1,
    parts: [
      { part: "brief", text: newBrief, change: "rewritten" },
      ...parts.slice(1, 2),
      { part: "note", text: "Keep it small." },
      ...parts
        .slice(2)
        .map((part) => (part.from === "errors" ? { ...part, change: "leftOut" as const } : part)),
    ],
    memoryGiven: memoryGiven.filter(({ memoryId }) => memoryId !== leftOut.memoryId),
    memoryLeftOut: [leftOut],
    notSearched: [],
    command: null,
    changedFiles: [],
    notes: [],
    attempts: 1,
  };
}

const branchedFrom = {
  runId: "paths-given-run-1",
  stepId: "build",
  kind: "redo",
  note: "Keep it small.",
  changes,
} as const;

/** The example of a new path with changes, where the person looks at what the step was given. */
export const given: Lane = {
  works: [work("paths-given", { runs: [firstRun, secondRun({}, { branchedFrom })] })],
  pages: {},
  answers: {
    "paths-given": { stepDetails: ({ runId }) => Promise.resolve(changedDetails(runId)) },
  },
};
