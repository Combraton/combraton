// What came out of a run, in every shape it can have: long, short, without files, given up, or old.
import type { Workflow } from "@combraton/drawing";
import type {
  RunAnswer,
  RunFile,
  RunResult,
  RunView,
  ToldFileView,
} from "@combraton/drawing/views";

import { answersFor, changedFile } from "./changed-files.ts";
import { firstReceipt } from "./compare-data.ts";
import type { Answers, Lane } from "./lane.ts";
import { pickupWorkflow } from "./pickup.ts";
import { minute, runAt, step, work } from "./story.ts";

const answer = (said: string | null, change: Partial<RunAnswer> = {}): RunAnswer => ({
  stepId: "build",
  name: "Build the retry queue",
  agent: "codex",
  line: "Added a retry queue, a table and 6 tests.",
  said,
  reused: false,
  ...change,
});

const short = `# A message that fails is sent again for 6 hours

The provider sometimes says nothing for a minute. Then the shop gave up and the parcel stayed. Now the message waits in a queue and is sent again. Each one has a key, so nobody gets it twice.

| | Before | Now |
| --- | --- | --- |
| Tries for a message | 1 | up to 6 |
| The same message twice | after a restart | never |
| Failed messages in sight | no | on the admin page |`;

const part = (title: string) => `## ${title}

The queue writes the key of a message before it sends anything. When the key is there already, it stops. The database allows each key only once, so two workers in the same moment cannot both send it.

The first try goes out at once. The next ones wait for 1, 5, 20 and 60 minutes, and then for each hour up to the sixth. After that the message stands on the admin page and nothing more is sent.`;

const long = [
  short.split("\n\n|")[0],
  ...["Why it happened", "What I changed", "What I did not change", "How I tried it"].map(part),
  `| What happens | Before | Now |
| --- | --- | --- |
| A normal message | sent | sent |
| The provider says nothing | lost | sent again |
| A restart while sending | sent twice | sent once |
| The provider is down | lost | sent within 6 hours |`,
].join("\n\n");

const told = (path: string, what: string, change: Partial<ToldFileView> = {}): ToldFileView => ({
  path,
  what,
  stepId: "build",
  name: "Build the retry queue",
  state: "there",
  opens: path.replace("~", "/home/ana"),
  kind: "file",
  size: 4_120,
  changedAt: minute(12),
  changedSinceStart: true,
  ...change,
});

const outside = [
  told("~/Desktop/retries/cause.md", "Why the messages were lost"),
  told("~/Desktop/retries/failed-messages.csv", "The 214 messages of December"),
];

const few = [
  changedFile("src/notify/queue.ts", { added: 24, removed: 9 }),
  changedFile("src/notify/send.ts", { added: 11, removed: 4 }),
  changedFile("tests/notify/sent-twice.test.ts", { how: "added", added: 38, removed: 0 }),
];
const many: readonly RunFile[] = Array.from({ length: 14 }, (_, at) =>
  changedFile(`src/notify/messages/kind-${at + 1}.ts`, { added: 12 + at, removed: at }),
);

const providerNote = "I could not see the settings of the message provider";
const notes = {
  review: step("review", "done", { notChecked: [providerNote] }),
  build: step("build", "done", {
    notChecked: ["I did not try what happens with 10,000 messages"],
    changedFiles: 3,
  }),
};
const tests = step("tests", "done");
const noted = [
  "Not checked in “Build the retry queue”: I did not try what happens with 10,000 messages.",
  `Not checked in “Review the change”: ${providerNote}.`,
];

// About 1,800 letters, which an agent can write into one line.
const longNote = Array.from(
  { length: 12 },
  (_, at) =>
    `I did not try the queue with the messages of shop ${at + 1}, because its provider does not answer from here, and I cannot say whether a key is written there before each send.`,
).join(" ");

const over = { state: "done", endedAt: minute(31) } as const;
const passed = "Finished. “Notification tests” passed.";
const finished = runAt(passed, [notes.build, notes.review, tests], over);

const didNotRun = ["Review the change", "Notification tests"].map(
  (name) => `“${name}” did not run.`,
);

interface Example {
  readonly run?: RunView;
  readonly result: Partial<RunResult>;
  readonly files?: readonly RunFile[];
  /** The command of the check now, where it was another one in the run. */
  readonly command?: string;
}

const examples: Readonly<Record<string, Example>> = {
  result: { result: { answer: answer(short), files: outside, open: noted } },
  "result-changed": {
    result: { answer: answer(short), open: noted },
    command: "npm test -- notify refunds",
  },
  "result-plain": {
    result: {
      answer: answer("The messages wait in a queue now and are sent again. The tests pass."),
      open: noted.slice(1),
    },
    run: runAt(passed, [notes.review, tests], over),
  },
  "result-line": { result: { answer: answer(null), open: noted } },
  "result-long": {
    result: {
      answer: answer(long),
      files: [
        ...outside,
        told("~/Desktop/retries/old.log", "", { state: "gone", opens: null, kind: null }),
      ],
      open: noted,
    },
    files: many,
  },
  "result-no-files": {
    result: { answer: answer(short), files: outside, open: noted },
    files: [],
  },
  // Every agent finished without a word about what it did, so the server has no answer to give.
  "result-no-answer": {
    result: { files: outside, open: noted },
    run: runAt(
      passed,
      [
        ...["read", "errors", "plan"].map((id) =>
          step(id, "done", { line: "Finished without a word about it" }),
        ),
        step("window", "done"),
        { ...notes.build, line: "Finished without a word about it" },
        notes.review,
        tests,
      ],
      over,
    ),
  },
  "result-many-open": {
    result: {
      answer: answer(short),
      open: [
        ...noted,
        ...Array.from({ length: 7 }, (_, at) => `Nothing checked what “Part ${at + 1}” changed.`),
      ],
    },
  },
  "result-long-note": {
    result: { answer: answer(short), files: outside },
    run: runAt(
      passed,
      [step("build", "done", { notChecked: [longNote], changedFiles: 3 }), notes.review, tests],
      over,
    ),
  },
  "result-ended": {
    result: {
      // As the server chooses it: of the agents that finished, the one that stands last.
      answer: answer(null, {
        stepId: "plan",
        name: "Plan the retry rules",
        agent: "claude",
        line: "One key per parcel and event stops a second send.",
      }),
      open: ["“Build the retry queue” was stopped before its end.", ...didNotRun],
    },
    run: runAt("You ended this run.", [step("build", "stopped", { line: "Stopped." })], {
      state: "ended",
      endedAt: minute(19),
    }),
    files: few.slice(0, 1),
  },
  // The tests failed as often as they may, and the person ended the run there.
  "result-failed": {
    result: {
      answer: answer("Messages wait in a queue now. One message can still go out twice."),
      open: ["“Notification tests” failed."],
    },
    run: runAt(
      "You ended this run.",
      [
        step("build", "done", { changedFiles: 3 }),
        step("review", "done"),
        step("tests", "failed", { line: "2 of 38 tests failed." }),
      ],
      { state: "ended", endedAt: minute(31) },
    ),
  },
  // From before agents were asked for what they did not check, and for files outside. The last words
  // of a step were always kept, so an old run has its answer.
  "result-old": {
    result: { answer: answer(null) },
    run: runAt(passed, [], over),
  },
};

const answersOf = ({ result, files = few }: Example, name: string): Answers => {
  const open = result.open ?? [];
  const receipt = {
    ...firstReceipt,
    notProved: open,
    files: files.map(({ path }) => path),
  };
  const toMerge = files.map(({ path, how }) => ({
    path,
    how: how === "renamed" ? "changed" : how,
    patch: null,
  }));
  return {
    ...answersFor(files),
    runResult: ({ runId }) => Promise.resolve({ runId, answer: null, files: [], open, ...result }),
    receipt: ({ runId }) => Promise.resolve({ ...receipt, runId }),
    toMerge: () => Promise.resolve({ state: `seen ${name}`, files: toMerge, notProved: open }),
    merge: () => Promise.resolve({ result: "merged", files: receipt.files, kept: null }),
  };
};

const drawnWith = (command: string): Workflow => ({
  ...pickupWorkflow,
  steps: pickupWorkflow.steps.map((one) => (one.kind === "check" ? { ...one, command } : one)),
});

/** The examples of what came out of a run. */
export const results: Lane = {
  works: Object.entries(examples).map(([name, { run = finished, command }]) =>
    work(name, { runs: [run], ...(command ? { workflow: drawnWith(command) } : {}) }),
  ),
  pages: {},
  answers: Object.fromEntries(
    Object.entries(examples).map(([name, example]) => [name, answersOf(example, name)]),
  ),
};
