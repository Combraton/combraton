import * as Schema from "effect/Schema";
import { describe, expect, it } from "vite-plus/test";

import {
  CallError,
  type CallAnswer,
  type CallInput,
  type CallName,
  calls,
} from "../src/views/index.ts";
import { example, step as stepView } from "./examples.ts";
import { aboutFiles } from "./files.ts";
import { inBranch } from "./in-branch.ts";
import { moreRuns } from "./more-runs.ts";
import { projectWork } from "./project-work.ts";
import { proposals } from "./proposals.ts";
import { runResult } from "./run-result.ts";
import { aboutSchedules } from "./schedule.ts";
import { watching } from "./watching.ts";

type Examples = {
  readonly [Name in CallName]: {
    readonly input: CallInput<Name>;
    readonly answer: CallAnswer<Name>;
  };
};

const { workflow, problem } = example;
const template = { templateId: "bug", from: "project", workflow } as const;
const { workflow: _workflow, steps: _steps, ...runWithoutDrawing } = example.run;
const run = { runId: "run-1" };
const step = { runId: "run-1", stepId: "fix" };
const inProject = { projectId: "project-1" };

const examples: Examples = {
  ...watching,
  createWork: {
    input: {
      ...inProject,
      goal: "Mend it",
      from: { kind: "agent", agent: "gemini", model: null },
      chatId: null,
    },
    answer: { workId: "work-1" },
  },
  changeWorkflow: {
    input: { workId: "work-1", basedOn: 3, workflow, values: { test_command: "npm test" } },
    answer: {
      problems: [problem],
      canRun: false,
      change: { sentence: "Claude Code now reviews." },
      version: 4,
    },
  },
  askForChange: { input: { workId: "work-1", words: "Add a review" }, answer: {} },
  stopDrawing: { input: { workId: "work-1" }, answer: {} },
  archiveWork: { input: { workId: "work-1", archived: true }, answer: {} },
  askWorkflow: {
    input: { workId: "work-1", words: "Is it done?", by: { agent: "codex", model: null } },
    answer: { chatId: "workflow-chat:1" },
  },
  ...proposals,
  startRun: { input: { workId: "work-1", seen: 3 }, answer: run },
  ...moreRuns,
  ...aboutSchedules,
  answer: {
    input: { ...run, requestId: "request-1", answer: { kind: "sendBack", note: "Shorter." } },
    answer: {},
  },
  takeBackPermission: { input: { ...run, requestId: "request-1" }, answer: {} },
  stopStep: { input: step, answer: {} },
  continueRun: { input: { ...run, redo: true, note: "" }, answer: {} },
  endRun: { input: run, answer: {} },
  stepDetails: { input: { ...step, round: null }, answer: example.stepDetails },
  chatRounds: {
    input: { chatId: "chat-1" },
    answer: {
      rounds: [
        { messageId: "m-1", round: 2, reasons: [{ by: "check", name: "Tests", why: "npm test" }] },
      ],
    },
  },
  branchPlaces: { input: run, answer: { places: [{ stepId: "plan", kept: ["plan"] }] } },
  chatGoal: { input: { chatId: "chat-1" }, answer: { goal: "Paint it red" } },
  runLog: {
    input: run,
    answer: {
      chats: [{ stepId: "fix", chatId: "chat-1", from: "2026-12-24T10:00:00.000Z", to: null }],
      lines: [
        {
          number: 4,
          at: "2026-12-24T10:03:00.000Z",
          event: {
            type: "round",
            stepId: "fix",
            round: 2,
            reasons: [{ by: "check", name: "Tests", why: "npm test" }],
          },
        },
        { number: 9, at: "2026-12-24T10:08:00.000Z", event: { type: "ended" } },
      ],
    },
  },
  branchFrom: {
    input: { ...step, kind: "redo", note: "No cache", by: { agent: "codex", model: null } },
    answer: { runId: "run-2" },
  },
  compare: { input: { workId: "work-1" }, answer: example.comparison },
  toMerge: {
    input: run,
    answer: {
      state: "state-1",
      files: [{ path: "a.ts", how: "removed", patch: null }],
      notProved: ["Nothing checked the last change."],
    },
  },
  merge: {
    input: { ...run, seen: "state-1" },
    answer: { result: "clash", files: ["a.ts"] },
  },
  receipt: { input: run, answer: example.receipt },
  runResult: { input: run, answer: runResult },
  ...aboutFiles,
  toBranch: { input: run, answer: inBranch },
  keepBranch: {
    input: { ...run, seen: "state-1", branch: "combraton/mend-it", message: "Mend it" },
    answer: { result: "kept", branch: "combraton/mend-it" },
  },
  toPullRequest: {
    input: run,
    answer: {
      ...inBranch,
      repository: "github.com/a-person/shop",
      pushedTo: null,
      into: "main",
      account: "a-person",
      commits: [{ title: "Tidy up", by: "A Person" }],
      moreCommits: 0,
      unsure: [],
      moreUnsure: 0,
      hooks: { run: true, files: ["pre-push"], commands: [{ name: "lint", command: "npm test" }] },
      existing: null,
    },
  },
  openPullRequest: {
    input: { ...run, seen: "state-1", title: "Mend it", body: "It does", uncommittedToo: false },
    answer: {
      result: "opened",
      pullRequest: { url: "https://github.com/a-person/shop/pull/7", number: 7 },
      isNew: true,
    },
  },
  listOldFolders: {
    input: {},
    answer: {
      works: [
        {
          workId: "work-1",
          title: "Mend the login",
          endedAt: "2026-12-24T10:00:00.000Z",
          folders: [
            { runId: "run-1", path: "first", holds: "merged", state: "a1b2", bytes: 1_200_000 },
            { runId: "run-2", path: "second", holds: "unknown", state: "", bytes: null },
          ],
        },
      ],
    },
  },
  removeOldFolder: { input: { ...run, seen: "a1b2" }, answer: {} },
  getProject: { input: inProject, answer: example.project },
  projectWork: { input: inProject, answer: { works: [projectWork] } },
  saveProjectSetup: {
    input: { ...inProject, setup: { prepareCommand: null, copyFiles: [] } },
    answer: {},
  },
  saveDrawingRules: { input: { ...inProject, text: "" }, answer: {} },
  listTemplates: {
    input: inProject,
    answer: { templates: [template], broken: [{ file: "bug.json", text: "It is no JSON." }] },
  },
  saveTemplate: {
    input: { ...inProject, workflow, share: true, replaces: null },
    answer: { template, problems: [] },
  },
  removeTemplate: { input: { ...inProject, templateId: "bug" }, answer: {} },
  describeTemplate: {
    input: { ...inProject, words: "Mends a bug", agent: "minimax", model: "MiniMax-M4" },
    answer: example.checkResult,
  },
  listMemory: { input: inProject, answer: { isOn: true, memories: [example.memory] } },
  saveMemory: {
    input: { ...inProject, kind: "finding", text: "It is the date.", files: [], chatId: "chat-1" },
    answer: { memoryId: "memory-1" },
  },
  decideMemory: { input: { memoryIds: ["memory-1"], keep: true }, answer: {} },
  changeMemory: {
    input: { ...inProject, memoryId: "memory-1", text: "It is the time.", files: ["src/date.ts"] },
    answer: { memoryId: "memory-2" },
  },
  turnMemory: { input: { ...inProject, on: false }, answer: {} },
  connectTelegram: { input: { botKey: "1:abc" }, answer: {} },
  allowTelegramAccount: { input: { accountId: "42", allowed: false }, answer: {} },
  disconnectTelegram: { input: {}, answer: {} },
};

type AnySchema = Schema.Codec<unknown, unknown>;
const readBack = (schema: AnySchema, value: unknown): unknown => {
  const sent = JSON.stringify(Schema.encodeUnknownSync(schema)(value));
  return Schema.decodeUnknownSync(schema, { onExcessProperty: "error" })(JSON.parse(sent));
};
const isRead = (schema: AnySchema, value: unknown) =>
  Schema.decodeUnknownExit(schema)(value)._tag === "Success";

const cases = (Object.keys(calls) as CallName[]).flatMap((name) => [
  { of: `${name} input`, schema: calls[name].input as AnySchema, value: examples[name].input },
  { of: `${name} answer`, schema: calls[name].answer as AnySchema, value: examples[name].answer },
]);
// "nothing" has no field that could be missing.
const withFields = cases.filter(({ value }) => Object.keys(value).length > 0);

describe("the list of calls", () => {
  it.each(cases)("$of comes through the wire as it was", ({ schema, value }) => {
    expect(readBack(schema, value)).toEqual(value);
  });

  it("asks for the words of one step, and stops only the agent that a page saw", () => {
    const asked = { workId: "work-1", words: "", mends: { stepId: "build" } };
    expect(readBack(calls.askForChange.input, asked)).toEqual(asked);
    const stop = { workId: "work-1", seen: { startedAt: "2026-12-24", isDrawing: true } };
    expect(readBack(calls.stopDrawing.input, stop)).toEqual(stop);
  });

  it.each(withFields)("$of refuses a missing field", ({ schema, value }) => {
    for (const field of Object.keys(value)) {
      const { [field]: _missing, ...broken } = value as Record<string, unknown>;
      expect(isRead(schema, broken), field).toBe(false);
    }
  });

  it.each([
    { type: "step", runId: "run-1", step: stepView("fix") },
    { type: "run", run: runWithoutDrawing },
  ])("sends a small update of the work: $type", (update) => {
    expect(readBack(calls.watchWork.answer, update)).toEqual(update);
  });

  it("asks for the right to operate for everything that changes something", () => {
    const reading = Object.entries(calls).filter(([, call]) => call.scope === "read");
    expect(reading.map(([name]) => name)).toEqual([
      "watchAllWork",
      "watchWork",
      "watchCheck",
      "watchTelegram",
      "listProposals",
      "showProposal",
      "toSchedule",
      "listRuns",
      "showRun",
      "toRunAgain",
      "startPlaces",
      "stepDetails",
      "chatRounds",
      "chatGoal",
      "runLog",
      "branchPlaces",
      "compare",
      "toMerge",
      "receipt",
      "runResult",
      "runFiles",
      "runFileLines",
      "runFilePicture",
      "toBranch",
      "toPullRequest",
      "listOldFolders",
      "getProject",
      "projectWork",
      "listTemplates",
      "listMemory",
    ]);
  });
});

const encodeCallError = Schema.encodeSync(CallError);

describe("CallError", () => {
  it("has a reason, a sentence and one next action", () => {
    const error = new CallError({
      reason: "notGit",
      message: "This folder is not a git repository.",
      nextAction: "Run git init in it.",
    });
    expect(encodeCallError(error)).toEqual({
      _tag: "CallError",
      reason: "notGit",
      message: "This folder is not a git repository.",
      nextAction: "Run git init in it.",
    });
  });
});
