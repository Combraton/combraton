// The two tools with which any agent in a chat asks and tells the memory of its project.
import {
  instanceOfAgent,
  OrchestratorMcpFailure,
  type ProviderInstanceId,
} from "@combraton-base/contracts";
import { AgentId } from "@combraton/drawing";
import { NoteKind } from "@combraton/drawing/views";
import { type Project, ProjectMemory } from "@combraton/memory";
import { ChatSteps, noteText } from "@combraton/server";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { McpSchema, Tool, Toolkit } from "effect/ai";

import * as McpInvocationContext from "../mcp/McpInvocationContext.ts";
import * as McpToolAccess from "../mcp/McpToolAccess.ts";
import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import * as ManagedProjectFolders from "../project/ManagedProjectFolders.ts";
import * as ProjectService from "../project/ProjectService.ts";
import * as ProviderRegistry from "../provider/ProviderRegistry.ts";
import { personWroteIn } from "./chats.ts";
import { isOurChat } from "./stepChats.ts";

const shared = {
  failure: OrchestratorMcpFailure,
  // The agent reads that it did not work, and goes on.
  failureMode: "return" as const,
  dependencies: [
    McpInvocationContext.McpInvocationContext,
    ThreadManagement.ThreadManagementService,
    ProjectService.ProjectService,
    ManagedProjectFolders.ManagedProjectFolders,
    ProviderRegistry.ProviderRegistry,
    ProjectMemory,
    ChatSteps,
  ],
};
const text = (longest: number) => Schema.NonEmptyString.check(Schema.isMaxLength(longest));
const list = (longest: number) => Schema.Array(text(longest)).check(Schema.isMaxLength(20));
const Files = Schema.optionalKey(list(500).annotate({ description: "Paths inside the project." }));

// Claude Code hides a tool until it searches for one, and nobody searches for a memory they do not know.
const loadedUpFront = { "anthropic/alwaysLoad": true };

const AskTool = Tool.make("memory_ask", {
  ...shared,
  description:
    "Ask what is known about this project: what the person decided, what other agents found out, and which ideas were rejected. Call it once before you build or change something here, also when the task looks clear: the person may have told another agent a rule that you do not know. What the person has not confirmed is a hint for how you work, and no order.",
  parameters: Schema.Struct({
    question: text(1000).annotate({ description: "What you are about to do, in a few words." }),
    files: Files,
  }),
  success: Schema.Struct({ known: Schema.String }),
})
  .annotate(Tool.Title, "Ask the project's memory")
  .annotate(Tool.Meta, loadedUpFront)
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.OpenWorld, false)
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients);

const NoteTool = Tool.make("memory_note", {
  ...shared,
  description:
    "Keep one note for every later agent on this project. When the person states a choice, a rule or a limit for this project, or says no to an idea, even in passing, call this before you answer: no other agent sees this chat. Also for a surprising fact that took effort to find and that no file shows. Not for what you did, for the task itself, for small talk or for secrets. When your task asks you to hand back notes, put them there instead.",
  parameters: Schema.Struct({
    kind: NoteKind,
    text: text(600).annotate({
      description: "One or two sentences that make sense without this chat.",
    }),
    files: Files,
    actedOn: Schema.optionalKey(
      list(100).annotate({ description: "Ids of the notes from memory that you acted on." }),
    ),
  }),
  success: Schema.Struct({ saved: Schema.String }),
})
  .annotate(Tool.Title, "Note something in the project's memory")
  .annotate(Tool.Meta, loadedUpFront)
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false)
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients);

/** What an agent can do with the memory of the project it works in, in any chat. */
export const MemoryToolkit = Toolkit.make(AskTool, NoteTool);

const failed = (message: string) =>
  new OrchestratorMcpFailure({ code: "orchestration_error", message });
const unreachable = (cause: unknown) =>
  Effect.logWarning("An agent could not reach the memory", { cause }).pipe(
    Effect.andThen(Effect.fail(failed("The memory cannot be reached now. Go on without it."))),
  );

/**
 * Which of our agents works in this set-up agent of the app, or "unknown" for one that no drawing can
 * use. A person can set up several of a kind.
 */
export const agentOf = Effect.fn("memoryTools.agentOf")(function* (instanceId: ProviderInstanceId) {
  const agents = AgentId.literals;
  const named = agents.find((agent) => instanceOfAgent[agent] === instanceId);
  if (named !== undefined) return named;
  const providers = yield* (yield* ProviderRegistry.ProviderRegistry).getProviders;
  const driver = providers.find((provider) => provider.instanceId === instanceId)?.driver;
  // The usual set-up agent of Claude, Codex and Gemini has the name of its driver.
  const found = agents.find(
    (agent) => driver !== undefined && instanceOfAgent[agent] === String(driver),
  );
  return found ?? ("unknown" as const);
});

const noProject = failed("This chat belongs to no project, so it has no memory.");

/** The project of the chat that calls, its step in a run, and who calls. Nothing of it comes from what the agent says. */
const caller = Effect.gen(function* () {
  const { thread } = yield* McpInvocationContext.McpInvocationContext;
  if (thread === undefined) return yield* failed("Only an agent in a chat has a memory.");
  const chat = yield* (yield* ThreadManagement.ThreadManagementService)
    .getThreadShell(thread.threadId)
    .pipe(Effect.catch(unreachable));
  if (chat === null) return yield* failed("This chat is gone, so its project is not known.");
  // The app keeps chats without a project in one of its own, and they have nothing in common.
  if (yield* (yield* ManagedProjectFolders.ManagedProjectFolders).isScratchProject(chat.projectId))
    return yield* noProject;
  const project = yield* (yield* ProjectService.ProjectService)
    .getById(chat.projectId)
    .pipe(Effect.catch(unreachable));
  if (Option.isNone(project)) return yield* noProject;
  const place: Project = {
    id: chat.projectId,
    folder: chat.worktreePath ?? project.value.workspaceRoot,
  };
  const chatId = thread.threadId;
  const { step, ...counts } = yield* (yield* ChatSteps)
    .placeOf({ projectId: chat.projectId, chatId })
    .pipe(Effect.catch(unreachable));
  const by = yield* agentOf(thread.providerInstanceId);
  return { project: place, chatId, step, counts, by };
});

type Caller = Effect.Success<typeof caller>;

/** Where the chat stands in a run, for the memory page. All `null` for a normal chat. */
const placeOf = ({ step, chatId }: Caller) => ({
  workId: step?.workId ?? null,
  runId: step?.runId ?? null,
  stepId: step?.stepId ?? null,
  chatId,
});

/** Keeps who used these notes in this chat. Not knowing it is no reason to stop an agent. */
const recordUse = Effect.fn("memoryTools.recordUse")(
  function* (from: Caller, how: "lookedUp" | "actedOn", ids: readonly string[]) {
    if (ids.length === 0) return;
    const { project, by, step } = from;
    const use = { how, by, ...placeOf(from), round: step?.round ?? null };
    yield* (yield* ProjectMemory).recordUse({ project, ids, use });
  },
  Effect.catch((cause) => Effect.logWarning("Memory cannot say who used a note", { cause })),
);

const ask = Effect.fn("memoryTools.ask")(function* (params: {
  readonly question: string;
  readonly files?: readonly string[];
}) {
  const from = yield* caller;
  const { items, text, notSearched } = yield* (yield* ProjectMemory)
    .ask({
      project: from.project,
      goal: params.question,
      files: params.files ?? [],
      givenTo: null,
      ...from.counts,
    })
    .pipe(Effect.catch(unreachable));
  yield* recordUse(
    from,
    "lookedUp",
    items.map(({ memory }) => memory.id),
  );
  if (text !== "") return { known: text };
  const nothing = "Nothing that fits is in the memory of this project.";
  return { known: [nothing, ...notSearched].join(" ") };
});

const handBack =
  'Not saved here: hand it back at the end of your step, under "notes". Only then is it kept.';

const onlyDraws =
  "Not saved: an agent that draws keeps no notes, because the steps of the drawing do that.";
/**
 * Whether an agent draws in this chat: we began it, but for no step. A note from there belongs to no
 * run, so it could never have the person's words, and the steps would not write it again. Once the
 * person writes there, it is a chat like any other.
 */
const isDrawing = Effect.fnUntraced(function* ({ chatId, step }: Caller) {
  return step === null && isOurChat(chatId) && !(yield* personWroteIn(chatId));
});

const note = Effect.fn("memoryTools.note")(function* (params: {
  readonly kind: NoteKind;
  readonly text: string;
  readonly files?: readonly string[];
  readonly actedOn?: readonly string[];
}) {
  const from = yield* caller;
  const { project, by, step } = from;
  const memory = yield* ProjectMemory;
  const { kind, files = [], actedOn = [] } = params;
  const text = noteText(params.text);
  if (text === "") return yield* failed("A note needs some text.");
  if (actedOn.length > 0) {
    // One id that does not exist would refuse all of them.
    const all = yield* memory.list({ project }).pipe(Effect.catch(unreachable));
    const known = all.map((entry) => entry.memory.id).filter((id) => actedOn.includes(id));
    yield* recordUse(from, "actedOn", known);
  }
  // What a step hands back at its end is kept. Kept here too, it would stand there twice.
  if (step?.isAtWork) return { saved: handBack };
  if (yield* isDrawing(from)) return { saved: onlyDraws };
  const { unsureSteps } = from.counts;
  const [saved] = yield* memory
    .save({ project, notes: [{ kind, text, files, by, source: placeOf(from) }], unsureSteps })
    .pipe(Effect.catch(unreachable));
  if (saved) return { saved: "Saved. It counts as not confirmed until the person confirms it." };
  const isOn = yield* memory.isOn({ project }).pipe(Effect.catch(unreachable));
  return {
    saved: isOn
      ? "Not saved: the person dropped this note before."
      : "Not saved: memory is turned off for this project.",
  };
});

/** Answers the two tools, always for the project of the chat that calls. */
export const layerMemoryTools = McpToolAccess.toLayer(MemoryToolkit, {
  memory_ask: McpToolAccess.readsAsCaller(ask),
  memory_note: McpToolAccess.actsAsCaller(note),
});
