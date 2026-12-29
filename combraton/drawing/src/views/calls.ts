// Every call between page and server, once. The wire, the server and the page all read this list.
import * as Schema from "effect/Schema";

import { CheckResult, Problem } from "../check.ts";
import { AgentId, Template, Workflow } from "../workflow.ts";
import { type Call, operate, read, watch } from "./call.ts";
import { RequestAnswer, StartFrom } from "./call-input.ts";
import { Comparison, MergeResult, ToMerge } from "./comparison.ts";
import { GivenChange } from "./given.ts";
import { MemoryRow, NoteKind } from "./memory-view.ts";
import { Change, OldFolders, ProjectSetup, ProjectView } from "./project.ts";
import { ProjectWork } from "./project-work.ts";
import { proposalCalls } from "./proposal.ts";
import { BranchResult, PullRequestResult, ToBranch, ToPullRequest } from "./publish.ts";
import { Receipt, RunResult } from "./receipt.ts";
import { OpenWhere, PictureSide, RunFileLines, RunFilePicture, RunFiles } from "./run-files.ts";
import { RunAgain, RunInList, StartPlaces } from "./run-list.ts";
import { RunLog } from "./run-log.ts";
import { BranchKind, BranchPlace, RunView } from "./run-view.ts";
import { scheduleCalls } from "./schedule.ts";
import { ChatRound, CheckNow, StepDetails } from "./step-details.ts";
import { TelegramView } from "./telegram-view.ts";
import { WorkListUpdate, WorkUpdate } from "./work-view.ts";

/** Why a call failed, for code that must tell the cases apart. */
export const CallProblem = Schema.Literals([
  "notFound",
  "notGit",
  "noCommit",
  "setupNeeded",
  "cannotRun",
  "notNow",
  "agentFailed",
  "wrongInput",
  "failed",
]);
export type CallProblem = typeof CallProblem.Type;

/** The one error of every call: a clear sentence, and one thing the person can do next. */
export class CallError extends Schema.TaggedError<CallError>()("CallError", {
  reason: CallProblem,
  message: Schema.String,
  nextAction: Schema.String,
  /** What the app can do for the person now, as a button beside the sentence. */
  offer: Schema.optionalKey(Schema.Literal("openFolder")),
}) {}

const nothing = Schema.Struct({});
const text = Schema.String;
const textOrNull = Schema.NullOr(Schema.String);
const intOrNull = Schema.NullOr(Schema.Int);
const changedFile = { runId: text, path: text, stepId: textOrNull, round: intOrNull };

/** The list. On the wire, each name has "combraton." in front. */
export const calls = {
  watchAllWork: watch({}, WorkListUpdate),
  watchWork: watch({ workId: text }, WorkUpdate),
  /** What the command of a check prints while it works, at most once a second. Only while a page looks. */
  watchCheck: watch({ runId: text, stepId: text }, CheckNow),
  watchTelegram: watch({}, TelegramView),

  createWork: operate(
    {
      projectId: text,
      goal: text,
      from: StartFrom,
      chatId: textOrNull,
      /**
       * An old draft that goes to the archive as soon as this work has a drawing. `seen` is the
       * `version` that the person looked at. If it was changed since, or ran, it stays where it is.
       */
      replaces: Schema.optionalKey(Schema.Struct({ workId: text, seen: Schema.Int })),
    },
    Schema.Struct({ workId: text }),
  ),
  changeWorkflow: operate(
    {
      workId: text,
      /**
       * The `version` of the drawing that the edit was made on. If the saved one has another by now,
       * the call is refused, so that no edit undoes one it never saw.
       */
      basedOn: Schema.Int,
      workflow: Workflow,
      values: Schema.Record(text, text),
    },
    Schema.Struct({
      problems: Schema.Array(Problem),
      canRun: Schema.Boolean,
      change: Schema.NullOr(Change),
      /** The number that this save got. It is the same as before when nothing is different. */
      version: Schema.Int,
    }),
  ),
  askForChange: operate({ workId: text, words: text }, nothing),
  /** Stops the agent that draws. A drawing that was there before stays. */
  stopDrawing: operate({ workId: text }, nothing),
  archiveWork: operate({ workId: text, archived: Schema.Boolean }, nothing),
  /**
   * Writes the person's words into the chat about this whole workflow, and begins it at the first
   * ones. Its agent can read the work and propose a change of it. `by` is who answers from now on.
   * `null` is the agent of this chat, and at first the one that drew.
   */
  askWorkflow: operate(
    {
      workId: text,
      words: text,
      by: Schema.NullOr(Schema.Struct({ agent: AgentId, model: textOrNull })),
    },
    Schema.Struct({ chatId: text }),
  ),
  ...proposalCalls,

  /**
   * A new draft with the same steps and the same answers in their blanks, and with another goal.
   * `seen` is the `version` of the drawing that the person looked at.
   */
  copyWork: operate(
    { workId: text, seen: Schema.Int, goal: text },
    Schema.Struct({ workId: text }),
  ),

  ...scheduleCalls,

  /** The first run. Nothing starts when the saved drawing has another `version` by now than `seen`. */
  startRun: operate({ workId: text, seen: Schema.Int }, Schema.Struct({ runId: text })),
  /** Every run of a piece of work, the newest first. */
  listRuns: read({ workId: text }, Schema.Struct({ runs: Schema.Array(RunInList) })),
  /** A run with its other path, also an old one, as they stand in a `WorkView`. */
  showRun: read({ runId: text }, Schema.Struct({ runs: Schema.Array(RunView) })),
  /** What the next run would be. Refused when none can start now. */
  toRunAgain: read({ workId: text }, RunAgain),
  /**
   * One more run from the first step, with `seen` as for the first run. `number` is that of the run
   * which the question showed. If the next one has another by now, nothing starts.
   */
  runAgain: operate(
    { workId: text, seen: Schema.Int, number: Schema.Int },
    Schema.Struct({ runId: text }),
  ),
  /** From which steps of a run a new one can start. Refused when none can start from this run. */
  startPlaces: read({ runId: text }, StartPlaces),
  /** Starts it. The steps before this one keep their results. `seen` and `number` are as above. */
  startFromStep: operate(
    { runId: text, stepId: text, seen: Schema.Int, number: Schema.Int },
    Schema.Struct({ runId: text }),
  ),
  answer: operate({ runId: text, requestId: text, answer: RequestAnswer }, nothing),
  /** `requestId` is of one in the run's `allowedForRun`. The agents ask for it again from then on. */
  takeBackPermission: operate({ runId: text, requestId: text }, nothing),
  stopStep: operate({ runId: text, stepId: text }, nothing),
  continueRun: operate({ runId: text, redo: Schema.Boolean, note: text }, nothing),
  endRun: operate({ runId: text }, nothing),
  /** `round` is `null` for the latest one. */
  stepDetails: read({ runId: text, stepId: text, round: Schema.NullOr(Schema.Int) }, StepDetails),
  /** The rounds in the chat of a step that began because the work was sent back. None for any other chat. */
  chatRounds: read({ chatId: text }, Schema.Struct({ rounds: Schema.Array(ChatRound) })),
  /** What the person asked for in a normal chat, without keys. `null` when it cannot be read. */
  chatGoal: read({ chatId: text }, Schema.Struct({ goal: textOrNull })),
  /** What happened in a run that the chats of its agents do not tell, and which chats these are. */
  runLog: read({ runId: text }, RunLog),

  /** From which steps a second path can go on now. Refused when none can start from this run. */
  branchPlaces: read(
    { runId: text, redo: Schema.optionalKey(text) },
    Schema.Struct({ places: Schema.Array(BranchPlace) }),
  ),
  /**
   * `by` is who does the step of a "redo" this time, `null` the same agent, model and effort as before.
   * Without `effort` the model takes its usual one.
   * `changes` is what only this step is given otherwise, in each of its rounds on the new path.
   */
  branchFrom: operate(
    {
      runId: text,
      stepId: text,
      kind: BranchKind,
      note: text,
      by: Schema.NullOr(
        Schema.Struct({ agent: AgentId, model: textOrNull, effort: Schema.optionalKey(text) }),
      ),
      changes: Schema.optionalKey(Schema.Array(GivenChange)),
    },
    Schema.Struct({ runId: text }),
  ),
  compare: read({ workId: text }, Comparison),
  /** What a merge would do now. The person sees this before they say yes. */
  toMerge: read({ runId: text }, ToMerge),
  /** `seen` is the `state` that the person saw. Anything else is never merged. */
  merge: operate({ runId: text, seen: text }, MergeResult),
  receipt: read({ runId: text }, Receipt),
  /** What came out of a run, also of an old one. Each call looks anew at the files outside its folder. */
  runResult: read({ runId: text }, RunResult),
  /** Which files a run changed until now, by name. Ask again when `filesNews` of the run is another. */
  runFiles: read({ runId: text }, RunFiles),
  /** What the whole run or one step changed in one of them. Without `round` it is the step's last one. */
  runFileLines: read(changedFile, RunFileLines),
  /** The same file as a picture, before or after that change. `path` only picks it from the list. */
  runFilePicture: read({ ...changedFile, side: PictureSide }, RunFilePicture),
  /**
   * Shows a file in a program on the computer of the server, or the folder when `path` is `null`. Only
   * for a person who sits there. `editor` is one of the programs that the app found, by its id.
   */
  openInProgram: operate(
    { where: OpenWhere, path: textOrNull, editor: text, line: Schema.NullOr(Schema.Int) },
    nothing,
  ),

  /** What a branch with the changes of a path would hold. Only a person asks for one: no agent can. */
  toBranch: read({ runId: text }, ToBranch),
  /**
   * Makes the branch in the person's repository, and touches neither their files nor the branch they
   * are on. `seen` is the `state` that they saw, and `message` what its commit says.
   */
  keepBranch: operate({ runId: text, seen: text, branch: text, message: text }, BranchResult),
  /** What a pull request would send. It asks the service where the project lies, so it can take long. */
  toPullRequest: read({ runId: text }, ToPullRequest),
  /**
   * Pushes the branch and opens the pull request with just this title and text. This leaves the
   * computer. `uncommittedToo` says that the person read which uncommitted lines of theirs go along.
   */
  openPullRequest: operate(
    { runId: text, seen: text, title: text, body: text, uncommittedToo: Schema.Boolean },
    PullRequestResult,
  ),

  /** The folders of all runs that are over, on this server. It measures them, so it can take long. */
  listOldFolders: read({}, Schema.Struct({ works: Schema.Array(OldFolders) })),
  /** For good. `seen` is the `state` in the list. When the files are others by now, nothing is removed. */
  removeOldFolder: operate({ runId: text, seen: text }, nothing),

  getProject: read({ projectId: text }, ProjectView),
  /** All work of the project that is not in the archive, the newest first. */
  projectWork: read({ projectId: text }, Schema.Struct({ works: Schema.Array(ProjectWork) })),
  saveProjectSetup: operate({ projectId: text, setup: ProjectSetup }, nothing),
  saveDrawingRules: operate({ projectId: text, text }, nothing),

  /** `broken` are shared files that cannot be used, each with what is wrong in it. */
  listTemplates: read(
    { projectId: text },
    Schema.Struct({
      templates: Schema.Array(Template),
      broken: Schema.Array(Schema.Struct({ file: text, text })),
    }),
  ),
  saveTemplate: operate(
    {
      projectId: text,
      workflow: Workflow,
      share: Schema.Boolean,
      replaces: textOrNull,
      /**
       * The replaced template as the page showed it. When it is another one by now, nothing is
       * saved. Left out, the new one goes over whatever is there.
       */
      seen: Schema.optionalKey(Workflow),
    },
    Schema.Struct({ template: Schema.NullOr(Template), problems: Schema.Array(Problem) }),
  ),
  removeTemplate: operate({ projectId: text, templateId: text }, nothing),
  describeTemplate: operate(
    { projectId: text, words: text, agent: AgentId, model: textOrNull },
    CheckResult,
  ),

  /** `isOn` is `false` when the person turned memory off for the agents of this project. */
  listMemory: read(
    { projectId: text },
    Schema.Struct({ isOn: Schema.Boolean, memories: Schema.Array(MemoryRow) }),
  ),
  saveMemory: operate(
    {
      projectId: text,
      kind: NoteKind,
      text,
      files: Schema.Array(text),
      chatId: textOrNull,
    },
    Schema.Struct({ memoryId: text }),
  ),
  decideMemory: operate({ memoryIds: Schema.Array(text), keep: Schema.Boolean }, nothing),
  /** The person's own words for a note. They are a new note, which takes the place of the old one. */
  changeMemory: operate(
    { projectId: text, memoryId: text, text, files: Schema.Array(text) },
    Schema.Struct({ memoryId: text }),
  ),
  turnMemory: operate({ projectId: text, on: Schema.Boolean }, nothing),

  connectTelegram: operate({ botKey: text }, nothing),
  allowTelegramAccount: operate({ accountId: text, allowed: Schema.Boolean }, nothing),
  disconnectTelegram: operate({}, nothing),
} satisfies Record<string, Call>;

/** The name of a call, without "combraton." in front. */
export type CallName = keyof typeof calls;
/** What the page sends with a call. */
export type CallInput<Name extends CallName> = (typeof calls)[Name]["input"]["Type"];
/** What the server answers. A watching call answers with many of them. */
export type CallAnswer<Name extends CallName> = (typeof calls)[Name]["answer"]["Type"];
