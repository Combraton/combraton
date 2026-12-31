import {
  checkWorkflow,
  cleanAnswers,
  describeChange,
  restoreChatCard,
  withChatInFront,
  type Workflow,
} from "@combraton/drawing";
import type { CallInput, Origin } from "@combraton/drawing/views";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
import * as SecureRandom from "effect/crypto/SecureRandom";

import { Drawings, newByAgent, wordsForAgent } from "./draw.ts";
import { isBeingDrawn, notNow, wrongInput } from "./errors.ts";
import { Following } from "./following.ts";
import { chatBefore } from "./from-chat.ts";
import { cardOfChat, titleOf } from "./goal.ts";
import { Live } from "./live.ts";
import type { PlanEvent } from "./plan-changes.ts";
import { folderToRunIn, refuseWithoutProject } from "./project-setup.ts";
import type { WorkRecord } from "./records.ts";
import { isSameDrawing, Store } from "./store.ts";
import { templateOf } from "./templates.ts";
import { WorkflowCopies } from "./workflow-copies.ts";
import { writtenAfter, writtenAtStart } from "./written.ts";
import { isWritingStep, withWordsTaken, wordsDecided } from "./written-step.ts";

type Start = Pick<WorkRecord, "origin" | "workflow" | "values" | "byAgent">;

/** How a new piece of work begins: with a drawing, or with the agent that will draw it. */
const startOf = Effect.fnUntraced(function* (input: CallInput<"createWork">, copyOf?: string) {
  const { from, chatId, projectId, goal } = input;
  if (from.kind === "agent") {
    if ((yield* wordsForAgent(goal)) === "") {
      return yield* wrongInput("There is no goal yet.", "Say what you want to have done.");
    }
    yield* folderToRunIn(projectId, "ask again");
    const { agent, model } = from;
    const byAgent = yield* newByAgent({ agent, model }, "");
    const start: Start = { origin: { kind: "agent", agent }, workflow: null, values: {}, byAgent };
    return start;
  }
  if (from.kind === "workflow") {
    const byPerson: Origin = { kind: "person", ...(copyOf !== undefined && { copyOf }) };
    const origin: Origin = chatId === null ? byPerson : { kind: "chat", chatId };
    const workflow = yield* readable(from.workflow);
    const values = cleanAnswers(from.values ?? {});
    return { origin, workflow, values, byAgent: null } satisfies Start;
  }
  const { templateId } = from;
  const values = cleanAnswers(from.values);
  const { workflow } = yield* templateOf(projectId, templateId);
  const origin: Origin = { kind: "template", templateId, name: workflow.name };
  if (chatId === null) return { origin, workflow, values, byAgent: null } satisfies Start;
  const chat = yield* chatBefore(chatId);
  const withChat = withChatInFront(workflow, chat?.agent ?? null);
  return { origin, workflow: withChat, values, byAgent: null } satisfies Start;
});

/** Refuses what the checker cannot read at all. Any other mistake is shown at its step. */
const readable = Effect.fnUntraced(function* (workflow: Workflow) {
  const { workflow: read, problems } = checkWorkflow(workflow, "person");
  return (
    read ??
    (yield* wrongInput(problems[0]?.text ?? "This is not a drawing.", "Start with another one."))
  );
});

/**
 * Makes a new piece of work, with its drawing or with an agent that draws it. Nothing runs yet.
 * `copyOf` is the work that it was copied from.
 */
export const createWork = Effect.fn("createWork")(function* (
  input: CallInput<"createWork">,
  copyOf?: string,
) {
  const { projectId, chatId } = input;
  yield* refuseWithoutProject(projectId);
  const start = yield* startOf(input, copyOf);
  // Empty in a drawing of a chat, whose goal is what the chat says when a run starts.
  const goal = input.goal.trim();
  const { workflow } = start;
  const workId = yield* (yield* SecureRandom.SecureRandom).uuidV4();
  const now = DateTime.formatIso(yield* DateTime.now);
  const asked = { goal, ...start };
  yield* (yield* Store).addWork({
    ...asked,
    workId,
    projectId,
    title: titleOf(asked),
    drawingState: workflow === null ? "drawing" : "draft",
    startedFromChat: chatId,
    startedFromStep:
      workflow === null
        ? null
        : cardOfChat(
            { origin: start.origin, startedFromChat: chatId, startedFromStep: null },
            workflow,
          ),
    sentBack: 0,
    lastChange: null,
    lastChanged: null,
    // What the person wrote in that chat before is for this work too, and nobody has a list of it.
    written: chatId === null ? writtenAtStart(asked, now) : null,
    changedByHand: false,
    changedByHandAt: null,
    replaces: input.replaces ?? null,
    workflowChat: null,
    archived: false,
    createdAt: now,
    updatedAt: now,
  });
  yield* (yield* Live).refresh(workId);
  const drawings = yield* Drawings;
  yield* workflow === null ? drawings.begin(workId) : drawings.putOldAway(workId);
  return { workId };
});

/** The proposal that a press applies or takes back, and who had this drawing: the agent or the person. */
interface OfProposal {
  readonly proposalId: string;
  readonly by: PlanEvent["proposedBy"];
}

/** The work after an edit, unless the edit was made on a drawing that is not there any more. */
const edited = Effect.fnUntraced(function* (
  work: WorkRecord,
  basedOn: number,
  changed: Pick<WorkRecord, "updatedAt" | "lastChange" | "values"> & {
    readonly workflow: Workflow;
    readonly proposal: OfProposal | null;
  },
) {
  const isWriting = isWritingStep(work);
  if (work.drawingState === "drawing" && !isWriting) return yield* isBeingDrawn();
  if (work.version !== basedOn) {
    return yield* notNow(
      "This drawing was changed somewhere else in the meantime.",
      "Look at it again, then make your change once more.",
    );
  }
  const { workflow, values, updatedAt, proposal } = changed;
  const isOther = !isSameDrawing(work, { workflow, values });
  const ofWords = proposal === null ? wordsDecided(work, { ...work, workflow }) : null;
  const lastChange = changed.lastChange ?? ofWords;
  const next: WorkRecord = {
    ...work,
    workflow,
    values,
    title: titleOf({ ...work, workflow, values }),
    drawingState: isWriting ? "drawing" : "draft",
    changedByHand: work.changedByHand || isOther,
    changedByHandAt: isOther && proposal === null ? updatedAt : work.changedByHandAt,
    startedFromStep: cardOfChat(work, workflow),
    lastChange: lastChange ?? work.lastChange,
    lastChanged:
      lastChange === null
        ? work.lastChanged
        : { at: updatedAt, ...(proposal && { proposalId: proposal.proposalId }) },
    written: writtenAfter(work, { workflow, values, updatedAt }),
    updatedAt,
  };
  return withWordsTaken(next);
});

/**
 * What an agent proposed is no edit by hand. What the person asked for stands only in the chat about the
 * workflow then, so nobody has all of their words here. `follow-run.ts` does the same for a run.
 */
const proposedTo = ({ changedByHand }: WorkRecord) => ({ changedByHand, written: null });

/**
 * Saves another drawing of a work, also one with mistakes: the person mends them later. The pages hear
 * of it with `Live.refresh`, which cannot be called before a transaction around this is over.
 */
export const saveEdit = Effect.fn("saveEdit")(function* (
  input: CallInput<"changeWorkflow">,
  proposal: OfProposal | null = null,
) {
  const { workId, basedOn } = input;
  const values = cleanAnswers(input.values);
  const store = yield* Store;
  const before = yield* store.work(workId);
  const changed = yield* readable(input.workflow);
  const workflow = before.workflow === null ? changed : restoreChatCard(before.workflow, changed);
  const { problems, canRun } = checkWorkflow(workflow, "person");
  const isRunning = (yield* store.runsOf(workId)).some(({ endedAt }) => endedAt === null);
  const said = before.workflow === null ? null : describeChange(before.workflow, workflow);
  const isOther = !Equal.equals(before.workflow, workflow) || !Equal.equals(before.values, values);
  const later = "The run that goes on now keeps its drawing. The next one takes this.";
  const sentence = isRunning && isOther ? [said, later].filter(Boolean).join(" ") : said;
  const updatedAt = DateTime.formatIso(yield* DateTime.now);
  const { version } = yield* store.changeWork(workId, (work) =>
    edited(work, basedOn, { workflow, values, updatedAt, lastChange: sentence, proposal }).pipe(
      Effect.map((next) =>
        (proposal?.by ?? "person") === "person" ? next : { ...next, ...proposedTo(work) },
      ),
    ),
  );
  return { problems, canRun, change: sentence === null ? null : { sentence }, version };
});

/** Saves an edit by hand. */
export const changeWorkflow = Effect.fn("changeWorkflow")(function* (
  input: CallInput<"changeWorkflow">,
) {
  const saved = yield* saveEdit(input);
  yield* (yield* Live).refresh(input.workId);
  return saved;
});

/**
 * Archives a piece of work, or unarchives it. Nothing that the person made is deleted: only copies
 * of the project go in which an agent drew and nobody changed anything since.
 */
export const archiveWork = Effect.fn("archiveWork")(function* (input: CallInput<"archiveWork">) {
  const { workId, archived } = input;
  const store = yield* Store;
  const change = Effect.gen(function* () {
    const isRunning = (yield* store.runsOf(workId)).some(({ endedAt }) => endedAt === null);
    if (archived && isRunning) {
      return yield* notNow("This work is still running.", "End the run first, then archive it.");
    }
    if (archived) yield* (yield* Drawings).archive(workId);
    yield* store.changeWork(workId, (work) => Effect.succeed({ ...work, archived }));
  });
  // Not while a run of it is about to start.
  yield* (yield* Following).oneByOne(workId)(change);
  yield* (yield* Live).refresh(workId);
  if (archived) yield* (yield* WorkflowCopies).remove(workId);
  return {};
});
