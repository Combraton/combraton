import { builtInTemplates, checkWorkflow, describeChange, type Workflow } from "@combraton/drawing";
import type { CallInput, Origin } from "@combraton/drawing/views";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
import * as SecureRandom from "effect/crypto/SecureRandom";

import { notBuiltYet, notFound, notNow, wrongInput } from "./errors.ts";
import { Following } from "./following.ts";
import { titleOf } from "./goal.ts";
import { Live } from "./live.ts";
import { projectFolderOf } from "./project-setup.ts";
import type { WorkRecord } from "./records.ts";
import { Store } from "./store.ts";

interface Drawing {
  readonly origin: Origin;
  readonly workflow: Workflow;
  readonly values: WorkRecord["values"];
}

/** The first drawing of a new piece of work. */
const drawingFrom = Effect.fnUntraced(function* ({ from, chatId }: CallInput<"createWork">) {
  if (from.kind === "agent") return yield* notBuiltYet();
  if (from.kind === "workflow") {
    const origin: Origin = chatId === null ? { kind: "person" } : { kind: "chat", chatId };
    return { origin, workflow: from.workflow, values: {} } satisfies Drawing;
  }
  const { templateId, values } = from;
  const template = builtInTemplates.find((one) => one.templateId === templateId);
  if (!template) return yield* notFound("template");
  const { workflow } = template;
  const origin: Origin = { kind: "template", templateId, name: workflow.name };
  return { origin, workflow, values } satisfies Drawing;
});

/** The card that a chat can be: the first one that an agent does and that waits for nothing. */
const cardOfChat = ({ steps }: Workflow) =>
  steps.find(({ kind, after }) => kind === "agent" && after.length === 0)?.id ?? null;

/** Refuses what the checker cannot read at all. Any other mistake is shown at its step. */
const readable = Effect.fnUntraced(function* (workflow: Workflow) {
  const { workflow: read, problems } = checkWorkflow(workflow, "person");
  return (
    read ??
    (yield* wrongInput(problems[0]?.text ?? "This is not a drawing.", "Start with another one."))
  );
});

/** Makes a new piece of work with its drawing. Nothing runs yet. */
export const createWork = Effect.fn("createWork")(function* (input: CallInput<"createWork">) {
  const { projectId, goal, chatId } = input;
  yield* projectFolderOf(projectId);
  const { origin, workflow: given, values } = yield* drawingFrom(input);
  const workflow = yield* readable(given);
  const workId = yield* (yield* SecureRandom.SecureRandom).uuidV4();
  const now = DateTime.formatIso(yield* DateTime.now);
  const asked = { goal: goal.trim(), origin, workflow, values };
  yield* (yield* Store).addWork({
    ...asked,
    workId,
    projectId,
    title: titleOf(asked),
    drawingState: "draft",
    startedFromChat: chatId,
    startedFromStep: chatId === null ? null : cardOfChat(workflow),
    sentBack: 0,
    lastChange: null,
    archived: false,
    createdAt: now,
    updatedAt: now,
  });
  yield* (yield* Live).refresh(workId);
  return { workId };
});

/** The work after an edit, unless the edit was made on a drawing that is not there any more. */
const edited = Effect.fnUntraced(function* (
  work: WorkRecord,
  { basedOn, values }: CallInput<"changeWorkflow">,
  changed: Pick<WorkRecord, "updatedAt" | "lastChange"> & { readonly workflow: Workflow },
) {
  if (work.drawingState === "drawing") {
    return yield* notNow("An agent is drawing this right now.", "Wait until its drawing is there.");
  }
  if (!Equal.equals(work.workflow, basedOn)) {
    return yield* notNow(
      "This drawing was changed somewhere else in the meantime.",
      "Look at it again, then make your change once more.",
    );
  }
  const { workflow, updatedAt, lastChange } = changed;
  const hasCard = workflow.steps.some(({ id }) => id === work.startedFromStep);
  const next: WorkRecord = {
    ...work,
    workflow,
    values,
    title: titleOf({ ...work, workflow, values }),
    drawingState: "draft",
    startedFromStep:
      work.startedFromChat === null || hasCard ? work.startedFromStep : cardOfChat(workflow),
    lastChange: lastChange ?? work.lastChange,
    updatedAt,
  };
  return next;
});

/** Saves an edit by hand, also one with mistakes: the person mends them later. */
export const changeWorkflow = Effect.fn("changeWorkflow")(function* (
  input: CallInput<"changeWorkflow">,
) {
  const { workId, basedOn, values } = input;
  const store = yield* Store;
  const workflow = yield* readable(input.workflow);
  const { problems, canRun } = checkWorkflow(workflow, "person");
  const said = basedOn === null ? null : describeChange(basedOn, workflow);
  const isRunning = (yield* store.runsOf(workId)).some(({ endedAt }) => endedAt === null);
  const before = yield* store.work(workId);
  const isOther = !Equal.equals(basedOn, workflow) || !Equal.equals(before.values, values);
  const later = "The run that goes on now keeps its drawing. The next one takes this.";
  const sentence = isRunning && isOther ? [said, later].filter(Boolean).join(" ") : said;
  const updatedAt = DateTime.formatIso(yield* DateTime.now);
  yield* store.changeWork(workId, (work) =>
    edited(work, input, { workflow, updatedAt, lastChange: sentence }),
  );
  yield* (yield* Live).refresh(workId);
  return { problems, canRun, change: sentence === null ? null : { sentence } };
});

/** Puts a piece of work away, or takes it back. Nothing of it is deleted. */
export const archiveWork = Effect.fn("archiveWork")(function* (input: CallInput<"archiveWork">) {
  const { workId, archived } = input;
  const store = yield* Store;
  const putAway = Effect.gen(function* () {
    const isRunning = (yield* store.runsOf(workId)).some(({ endedAt }) => endedAt === null);
    if (archived && isRunning) {
      return yield* notNow("This work is still running.", "End the run first, then put it away.");
    }
    yield* store.changeWork(workId, (work) => Effect.succeed({ ...work, archived }));
  });
  // Not while a run of it is about to start.
  yield* (yield* Following).oneByOne(workId)(putAway);
  yield* (yield* Live).refresh(workId);
  return {};
});
