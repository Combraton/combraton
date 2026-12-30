// The agent in the chat about a workflow proposes a change of the drawing. This only saves a proposal:
// nothing in this file may change a drawing or a run. That is `decide-proposal.ts`, for a person.
import {
  type AgentId,
  agentNames,
  carryOver,
  cleanText,
  keysHidden,
  listed,
  quoted,
  type Workflow,
} from "@combraton/drawing";
import type { CallError, PressOfProposal } from "@combraton/drawing/views";
import { wordsOfPerson } from "@combraton/drawing/workflow-chat";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
import * as SecureRandom from "effect/crypto/SecureRandom";
import { flow } from "effect/Function";
import * as Layer from "effect/Layer";

import { noneGoesOn } from "./change-plan.ts";
import { guideFor } from "./drawing-prompt.ts";
import { notNow, wrongInput } from "./errors.ts";
import { Following } from "./following.ts";
import { typedGoalOf } from "./goal.ts";
import { Live } from "./live.ts";
import { drawingFrom } from "./proposal-input.ts";
import { besidesDrawing } from "./proposal-answers.ts";
import { lastIdOf, otherSteps, placeOf } from "./proposal-place.ts";
import { changesIn, commandsToRead } from "./proposal-words.ts";
import { ReadyAgents } from "./ready-agents.ts";
import type { RunRecord } from "./records.ts";
import { ShownDrawings } from "./shown-drawings.ts";
import { Store } from "./store.ts";
import { WorkflowChats } from "./workflow-chats.ts";
import { workOf } from "./workflow-reading.ts";

/** What an agent wants to be different, and why, in its own words. */
export interface ProposedChange {
  readonly agent: AgentId;
  readonly workflow: Readonly<Record<string, unknown>>;
  readonly why: string;
}

/** Takes the proposals of the agent in the chat about a workflow. Any other chat is refused. */
export class WorkflowProposing extends Context.Service<
  WorkflowProposing,
  {
    /** The format, the rules and the agents for a drawing of this work. It saves nothing. */
    readonly guide: (chatId: string) => Effect.Effect<string, CallError>;
    /** Checks and saves a proposal, and says what the person will read. It starts nothing. */
    readonly propose: (chatId: string, change: ProposedChange) => Effect.Effect<string, CallError>;
  }
>()("@combraton/server/propose/WorkflowProposing") {}

/** Which drawing a proposal is a change of, for the agent. */
const whichOne = (runs: readonly RunRecord[]) =>
  noneGoesOn(runs) ? 'without a "path"' : 'with the "path" of the run';

/** The drawing that this agent read last, as it is now. Nobody asks the agent which one that was. */
const shownTo = Effect.fnUntraced(function* (chatId: string) {
  const { work, runs } = yield* workOf(chatId);
  const shown = (yield* ShownDrawings).lastOf(chatId);
  const next = `Read all parts of workflow_drawing ${whichOne(runs)}, then propose again.`;
  if (shown === null) return yield* notNow("You have not read the drawing of now.", next);
  if (shown.runId === null && !noneGoesOn(runs)) {
    return yield* notNow("You read the drawing for the next run, and not that of a run.", next);
  }
  if (shown.runId !== null && noneGoesOn(runs)) {
    const why = "This run does not go on any more, so a change is for the next run.";
    return yield* notNow(why, next);
  }
  const target = { workId: work.workId, runId: shown.runId, lastRunId: lastIdOf(runs) };
  const place = yield* placeOf(target);
  if (place.number !== shown.number) {
    return yield* notNow("This workflow has changed since you looked at it.", next);
  }
  return { target, place };
});

/** Refuses a step for an agent that cannot work now. One that had it before is the person's choice. */
const refuseNotReady = Effect.fnUntraced(function* (now: Workflow, proposed: Workflow) {
  const ready = yield* (yield* ReadyAgents).list;
  const before = new Map(now.steps.map((step) => [step.id, "agent" in step ? step.agent : null]));
  for (const step of otherSteps(now, proposed)) {
    if (!("agent" in step) || ready.includes(step.agent)) continue;
    if (before.get(step.id) === step.agent) continue;
    const names = listed(ready.map((agent) => agentNames[agent]));
    return yield* wrongInput(
      `${agentNames[step.agent]} is not ready, so it cannot do ${quoted(step.name)}.`,
      names === "" ? "No agent is ready now." : `These are ready: ${names}.`,
    );
  }
});

/** What a change does, in sentences. It refuses one that could not be applied as a whole now. */
const refuseImpossible = Effect.fnUntraced(function* (
  { now, begun, work, workWith, refuse }: Effect.Success<ReturnType<typeof placeOf>>,
  proposed: Workflow,
) {
  if (Equal.equals(now, proposed)) {
    return yield* wrongInput("This is the drawing as it is now.", "Change something in it first.");
  }
  const { left } = carryOver({ from: now, to: proposed, now, begun, isBack: false });
  if (left.length > 0) {
    return yield* notNow(
      left.map(({ why }) => why).join(" "),
      "Put it into a step that has not begun, or into a new step after it. To have the step itself done again, the person presses Redo there.",
    );
  }
  yield* refuseNotReady(now, proposed);
  const next = workWith(proposed, null);
  yield* refuse(next, proposed, []);
  return [...changesIn(now, proposed), ...(yield* besidesDrawing(work, next))];
});

/** The last words of the person in this chat, so that they see later what they had asked for. */
const askedIn = Effect.fnUntraced(
  function* (chatId: string) {
    const entries = yield* (yield* WorkflowChats).entriesOf(chatId);
    const last = entries.findLast(({ who }) => who === "person");
    return last === undefined ? null : keysHidden(wordsOfPerson(last.text)).trim();
  },
  Effect.catch((error) =>
    Effect.logWarning("What the person asked for could not be read", { error }).pipe(
      Effect.as(null),
    ),
  ),
);

const onceApplied: Readonly<Record<PressOfProposal["on"], string>> = {
  draft: "Applied, it starts nothing: this work has not run yet.",
  run: "Applied, the run goes on with it.",
  afterEnd: "Applied, the finished run goes on with it.",
  nextRun:
    "Applied, it starts nothing. It is for the next run, which begins when the person presses “Run it again”.",
};

const saved = (changes: readonly string[], on: PressOfProposal["on"]) =>
  [
    "Your proposal is saved. Nothing is changed and nothing has started. Only the person can apply it, at the drawing, and they read there what it does:",
    ...changes.map((change) => `- ${change}`),
    onceApplied[on],
    "Tell them in one or two sentences what you propose. Do not say that it is done.",
  ].join("\n");

const propose = Effect.fn("WorkflowProposing.propose")(function* (
  chatId: string,
  { agent, workflow, why }: ProposedChange,
) {
  const words = cleanText(keysHidden(why));
  if (words === "") return yield* wrongInput("There is no reason.", 'Say in "why" what it is for.');
  const { work } = yield* workOf(chatId);
  const store = yield* Store;
  const proposalId = yield* (yield* SecureRandom.SecureRandom).uuidV4();
  const asked = yield* askedIn(chatId);
  const check = Effect.gen(function* () {
    const { target, place } = yield* shownTo(chatId);
    const proposed = yield* drawingFrom(place.now, workflow);
    const changes = yield* refuseImpossible(place, proposed);
    const answers = target.runId === null ? place.workWith(proposed, null).values : {};
    const both = { before: place.now, after: proposed };
    yield* store.addProposal({
      ...target,
      proposalId,
      agent,
      before: place.now,
      workflow: proposed,
      goal: target.runId === null ? typedGoalOf(place.work) : null,
      why: words,
      asked,
      madeAt: DateTime.formatIso(yield* DateTime.now),
      state: "open",
      decidedAt: null,
      changes,
      commands: commandsToRead(both, place.values, answers).length,
      sent: null,
      done: null,
      takenBack: null,
    });
    return keysHidden(saved(changes, place.on));
  });
  // In the row of the decisions, so that no press on an older one stands between the check and this.
  const answer = yield* (yield* Following).oneByOne(work.workId)(check);
  yield* (yield* Live).refresh(work.workId);
  return answer;
  // The agent may be stopped. What is saved is told to the pages all the same.
}, Effect.uninterruptible);

const guide = Effect.fn("WorkflowProposing.guide")(function* (chatId: string) {
  const { work, runs } = yield* workOf(chatId);
  return `Nothing is saved yet. Read workflow_drawing ${whichOne(runs)} first: a proposal is a change of that drawing. In "workflow", write only what becomes different. "steps" is then the whole list in its order: a step that stays needs only its "id", one that changes its "id" and the changed fields, and one that you leave out is removed. "loops" and "blanks" are whole lists too, when you write them. What has begun cannot be changed any more.\n\nThis is what a whole drawing looks like, and what every one keeps to:\n\n${yield* guideFor(work.projectId)}`;
});

type Needs = Effect.Services<ReturnType<typeof guide | typeof propose>>;

/** Shares the row of the decisions and the pages with the calls of the person. */
export const layerWorkflowProposing = Layer.effect(
  WorkflowProposing,
  Effect.gen(function* () {
    const here = Effect.provideContext(yield* Effect.context<Needs>());
    return WorkflowProposing.of({
      guide: flow(guide, here),
      propose: flow(propose, here),
    });
  }),
);
