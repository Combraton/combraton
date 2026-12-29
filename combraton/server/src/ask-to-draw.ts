// The talk with an agent that draws: it answers, the checker reads the answer, and what is wrong goes back.
import {
  type AgentId,
  agentNames,
  type CheckResult,
  checkWorkflow,
  correctionPrompt,
  readWorkflowText,
  readWrittenStep,
  type Workflow,
} from "@combraton/drawing";
import { CallError, type DrawingCheck, type Trouble } from "@combraton/drawing/views";
import { type RunnerError, type StepHandle, StepRunner } from "@combraton/runner";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";

import { putBack } from "./drawing-copy.ts";
import { modelProblems, stepsToDo } from "./models.ts";
import type { DrawingCopy } from "./records.ts";

/** How often a drawing goes back to its agent before the person gets it as it is. */
const MOST_SENT_BACK = 2;
const LONGEST_WAIT = "10 minutes";

// The app asks each agent for a result as data and names a tool for it. The drawing is too long for that.
const HOW_TO_ANSWER = `How to answer: the JSON object is the text of your last message. If you are asked below to hand back a result with a tool, do that first, with the name of the drawing as "result" and no notes. Then write the JSON object, and nothing after it. Save no note in the memory of the project, because the steps of your drawing do that.`;

/** One drawing that an agent is asked for. */
export interface DrawingTask {
  /** Names each of its answers. */
  readonly drawingId: string;
  readonly projectId: string;
  /** A copy of the project, only for this drawing. */
  readonly copy: DrawingCopy;
  readonly agent: AgentId;
  readonly model: string | null;
  /** The name of the chat. */
  readonly title: string;
  readonly prompt: string;
  /** The step that a chat did already. Nobody runs it, so its model does not count. */
  readonly doneStep: string | null;
  /** The one step of a drawing whose words it writes. Nothing else of its answer is taken then. */
  readonly writes?: { readonly workflow: Workflow; readonly stepId: string };
}

/** Who wants to know how far it is. */
export interface DrawingNews<R = never> {
  /** An agent is at work. The first time this names its chat. */
  readonly started: (handle: StepHandle) => Effect.Effect<void, CallError, R>;
  /** The agent has answered, and the checker reads its drawing. */
  readonly checking: Effect.Effect<void, CallError, R>;
  /** The checker found something, and the drawing goes back for the first or second time. */
  readonly sentBack: (
    times: number,
    found: DrawingCheck["found"],
  ) => Effect.Effect<void, CallError, R>;
}

/** Names one answer of an agent. `sentBack` is how often its drawing came back before that. */
export const answerKey = (drawingId: string, sentBack: number) =>
  `${drawingId}/drawing/${sentBack + 1}`;

const again = "Let it draw again.";
const couldNot = (message: string, nextAction: string = again) =>
  new CallError({ reason: "agentFailed", message, nextAction });

// Their reason holds what MiniMax itself answered, or how a person gets Gemini going again.
const givesOwnReason = (agent: AgentId) => agent === "minimax" || agent === "gemini";

/** Why an agent gave no drawing, with the one thing that helps. */
function troubleOf(agent: AgentId, why: Trouble | null, reason: string | null): CallError {
  const name = agentNames[agent];
  const own = givesOwnReason(agent) ? reason : null;
  switch (why) {
    case "signedOut":
      if (own !== null) return couldNot(own, "Let it draw again after that.");
      return couldNot(`${name} is signed out.`, "Sign in to it, then let it draw again.");
    case "limitReached":
      // It can also be busy for a moment, with no limit used up.
      if (own !== null) return couldNot(own, "Let another agent draw, or draw again later.");
      return couldNot(
        `${name} has reached its usage limit.`,
        "Let another agent draw, or draw again when the limit is reset.",
      );
    case "crashed":
      return couldNot(`${name} broke off in the middle of the drawing.`);
    case "restarted":
      return couldNot(`Combraton was started again while ${name} was drawing.`);
    case "youStopped":
      return couldNot(`You stopped ${name} before the drawing was there.`);
    default:
      return couldNot(
        reason ?? `${name} ended without a drawing.`,
        "Let it draw again, or let another agent draw.",
      );
  }
}

/** The same for an end that the server knows about by itself. */
export const drawingCutOff = (agent: AgentId, why: "restarted" | "youStopped") =>
  troubleOf(agent, why, null);

/** Whether this trouble is the person's own stop. The words of it are made in one place only. */
export const isOwnStop = (agent: AgentId, { message }: Pick<CallError, "message">) =>
  message === drawingCutOff(agent, "youStopped").message;

const ownWords = new Set(["signedOut", "limitReached", "crashed", "restarted", "youStopped"]);
const isKnown = (why: string): why is Trouble => ownWords.has(why);

const fromAgent = (agent: AgentId) => (error: RunnerError) =>
  Effect.logWarning("An agent could not draw", error).pipe(
    Effect.andThen(
      Effect.fail(troubleOf(agent, isKnown(error.why) ? error.why : null, error.message)),
    ),
  );

/**
 * Looks after what an agent asks while it draws. It works in a copy and only reads, so nothing risky
 * is allowed. A question in words fails: nobody sees it, and the agent would wait forever.
 */
const refuseRequests = Effect.fnUntraced(function* (agent: AgentId, step: StepHandle) {
  const runner = yield* StepRunner;
  const question = yield* runner.requests(step).pipe(
    Stream.tap((request) =>
      request.kind === "permission"
        ? Effect.ignore(
            runner.answerRequest({ step, requestId: request.requestId, allowed: false }),
          )
        : Effect.void,
    ),
    Stream.filter((request) => request.kind === "question"),
    Stream.runHead,
    Effect.catch((error) =>
      Effect.logWarning("What an agent asks could not be read", error).pipe(
        Effect.as(Option.none()),
      ),
    ),
  );
  if (Option.isNone(question)) return yield* Effect.never;
  return yield* couldNot(
    `${agentNames[agent]} asked something instead of drawing: ${question.value.title}`,
    "Write the answer into your goal, then let it draw again.",
  );
});

/** Waits for one answer and reads it. */
const answerOf = Effect.fnUntraced(function* (agent: AgentId, handle: StepHandle) {
  const runner = yield* StepRunner;
  const end = yield* runner.waitForStep(handle).pipe(
    Effect.catch(fromAgent(agent)),
    Effect.raceFirst(refuseRequests(agent, handle)),
    Effect.timeoutOrElse({
      duration: LONGEST_WAIT,
      orElse: () =>
        Effect.fail(couldNot(`${agentNames[agent]} gave no answer for ${LONGEST_WAIT}.`)),
    }),
  );
  // Without a result as data, the drawing can still be there in words.
  if (end.outcome !== "done" && end.why !== "noResult") {
    return yield* troubleOf(agent, end.why, end.reason);
  }
  return end;
});

/** What the checker says about an answer. An agent has to keep the reading rules too. */
function checkAnswer(answer: { readonly said: string; readonly result: string }): CheckResult {
  const said = readWorkflowText(answer.said);
  const read = said.found ? said : readWorkflowText(answer.result);
  if (read.found) return checkWorkflow(read.input, "agent");
  const problem = said.found ? [] : [said.problem];
  return { workflow: null, problems: problem, canRun: false };
}

/** The same with the models that an agent mixed up. `help` stands behind each of them. */
const withModels = Effect.fnUntraced(function* (
  check: CheckResult,
  startedFromStep: string | null,
  help = "",
) {
  const wrong = yield* modelProblems(stepsToDo({ workflow: check.workflow, startedFromStep }));
  if (wrong.length === 0) return check;
  const told = wrong.map((problem) => ({ ...problem, text: `${problem.text}${help}` }));
  return { ...check, problems: [...check.problems, ...told], canRun: false };
});

const FOR_AGENT =
  ' Leave "model" out there, and the agent takes its usual one. The summary must not say that the agent uses that model. When the person asked for it, say there that this agent does not have it.';

/** Why a drawing goes back, for the person: the first thing, and how many more there are. */
function foundIn({ problems }: CheckResult): DrawingCheck["found"] {
  const first = problems.find(({ level }) => level === "mustFix") ?? problems[0];
  if (first === undefined) return null;
  return { text: first.text.replace(FOR_AGENT, ""), more: problems.length - 1 };
}

/** What a person may do with it. For them, the reading rules are only hints. */
const forPerson = (check: CheckResult, doneStep: string | null) =>
  check.workflow === null
    ? Effect.succeed(check)
    : withModels(checkWorkflow(check.workflow, "person"), doneStep);

/** The newer drawing, unless there is none or the person could only run the older one. */
const betterOf = (older: CheckResult, newer: CheckResult): CheckResult => {
  if (newer.workflow === null) return older.workflow === null ? newer : older;
  return older.canRun && !newer.canRun ? older : newer;
};

/**
 * Asks an agent for a drawing, in a chat of its own. What the checker finds goes back to it at most
 * twice, and each time the files of the copy are as they were: only the drawing counts. After that
 * this gives the last drawing that can run, or the last one with what is wrong in it, or none when no
 * answer held one. When it fails, the agent can still be at work, and the caller has to stop it.
 */
export const askToDraw = Effect.fn("askToDraw")(function* <R>(
  task: DrawingTask,
  news: DrawingNews<R>,
) {
  const { drawingId, projectId, copy, agent, model, title, doneStep, writes } = task;
  const ask = Effect.fnUntraced(function* (sentBack: number, text: string, chatId?: string) {
    const handle = yield* (yield* StepRunner)
      .startStep({
        key: answerKey(drawingId, sentBack),
        projectId,
        kind: "agent",
        folder: copy.folder,
        title,
        agent,
        ...(model === null ? {} : { model }),
        brief: `${text}\n\n${HOW_TO_ANSWER}`,
        files: "reads",
        ...(chatId === undefined ? {} : { chatId }),
      })
      .pipe(Effect.catch(fromAgent(agent)));
    yield* news.started(handle);
    return handle;
    // An agent that has started is always known, so that it can be stopped.
  }, Effect.uninterruptible);

  const answerTo = Effect.fnUntraced(function* (handle: StepHandle) {
    const answer = yield* answerOf(agent, handle);
    yield* news.checking;
    yield* putBack({ ...copy, chatId: handle.chatId });
    const check = checkAnswer(answer);
    if (writes === undefined) return yield* withModels(check, doneStep, FOR_AGENT);
    if (check.workflow === null) return check;
    return readWrittenStep(writes.workflow, writes.stepId, check.workflow);
  });
  const shown = (check: CheckResult) =>
    writes === undefined ? forPerson(check, doneStep) : Effect.succeed(check);

  let handle = yield* ask(0, task.prompt);
  let last = yield* answerTo(handle);
  let best = yield* shown(last);
  for (let times = 1; times <= MOST_SENT_BACK && !last.canRun; times += 1) {
    yield* news.sentBack(times, foundIn(last));
    handle = yield* ask(times, correctionPrompt(last.problems), handle.chatId);
    last = yield* answerTo(handle);
    best = betterOf(best, yield* shown(last));
  }
  return best;
});
