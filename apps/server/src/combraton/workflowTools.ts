// The tools with which the agent in the chat about a workflow reads that work and proposes a change of
// it. A proposal does nothing before a person applies it, and no tool can do that. An agent in such a
// chat is given nothing else by our server.
import { OrchestratorMcpFailure } from "@combraton-base/contracts";
import { type CallError, PathName } from "@combraton/drawing/views";
import { WorkflowProposing, WorkflowReading } from "@combraton/server";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { McpSchema, Tool, Toolkit } from "effect/ai";

import * as McpInvocationContext from "../mcp/McpInvocationContext.ts";
import * as McpToolAccess from "../mcp/McpToolAccess.ts";
import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import * as ProviderRegistry from "../provider/ProviderRegistry.ts";
import { agentOf } from "./memoryTools.ts";
import { isWorkflowChat, workflowTools } from "./workflowChatIds.ts";

const part = Schema.optionalKey(
  Schema.Int.check(Schema.isGreaterThan(0)).annotate({
    description: "Which part of a long text. The answer says how many there are.",
  }),
);
const path = Schema.optionalKey(
  PathName.annotate({
    description: "The first path when it is left out, or the new path from a step.",
  }),
);
const Id = Schema.NonEmptyString.check(Schema.isMaxLength(200));

/** A tool that reads. Nothing in what an agent gives can name another chat or another work. */
const reads = <const Name extends string, Fields extends Schema.Struct.Fields>(
  name: Name,
  title: string,
  description: string,
  fields: Fields,
) =>
  Tool.make(name, {
    description,
    parameters: Schema.Struct(fields),
    success: Schema.Struct({ answer: Schema.String }),
    failure: OrchestratorMcpFailure,
    // The agent reads what was wrong, and goes on.
    failureMode: "return",
    dependencies: [
      McpInvocationContext.McpInvocationContext,
      ThreadManagement.ThreadManagementService,
      WorkflowReading,
    ],
  })
    .annotate(Tool.Title, title)
    // Claude Code hides a tool until it searches for one. These are all that this agent has.
    .annotate(Tool.Meta, { "anthropic/alwaysLoad": true })
    .annotate(Tool.Readonly, true)
    .annotate(Tool.Destructive, false)
    .annotate(Tool.OpenWorld, false)
    .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients);

const StateTool = reads(
  "workflow_state",
  "Look at the work",
  "Where the work of this chat stands now: the goal, each step with its state, and what waits for the person. It takes nothing but a part, and is always about the work of this chat.",
  { part },
);
const StepTool = reads(
  "workflow_step",
  "Look at a step",
  "One step of the work of this chat: what it was asked, what came out, what a check printed, and what the agent says it did not check.",
  { step: Id.annotate({ description: "The id of the step, as in workflow_state." }), path, part },
);
const StepChatTool = reads(
  "workflow_step_chat",
  "Read the chat of a step",
  "What the agent of a step said and did, in parts. Without a part it is the last one. Without a step it is the chat of the agent that drew.",
  {
    step: Schema.optionalKey(
      Id.annotate({ description: "The id of the step, as in workflow_state." }),
    ),
    path,
    part,
  },
);
const DrawingTool = reads(
  "workflow_drawing",
  "Look at the drawing",
  "The whole drawing of the work of this chat, with the brief of each step. With a path it is the one that the run on that path uses.",
  { path, part },
);
const FilesTool = reads(
  "workflow_files",
  "See which files changed",
  "The names of the files that each step of the work changed. It does not show what is in them.",
  { path, part },
);
const FileTool = reads(
  "workflow_file",
  "Read a file of the project",
  "The text of one file in your copy of the project, or the names in one folder. It is not the folder of a run and not the one of the person: the answer begins with when the copy was made. It reads text up to 200 kB, hides keys, and gives nothing of .git. If you have a tool of your own that reads files, use that one.",
  {
    file: Schema.optionalKey(
      Schema.NonEmptyString.check(Schema.isMaxLength(4096)).annotate({
        description:
          'The path from the top of the copy, with "/", such as "src/index.ts". The top folder when it is left out.',
      }),
    ),
    part,
  },
);

const ProposeTool = Tool.make("propose_change", {
  description:
    'Propose another drawing for the work of this chat, when the person asks for other steps here. It saves a proposal and changes nothing: only the person can apply it, at the drawing. Read all of workflow_drawing first: with the "path" of the run while that run is open or can go on, else without a "path", for the first or the next run. Call this without "workflow" once to read the format, the rules and the agents that are ready. A new step has no "model" and no "effort", unless the person named one for it in this chat: without them it gets what the person usually takes. How hard or how important its work is, is no reason for one. A step that is there keeps its agent, model and effort: leave these fields out, unless the person asked for another.',
  parameters: Schema.Struct({
    workflow: Schema.optionalKey(
      Schema.Record(Schema.String, Schema.Unknown).annotate({
        description:
          'What becomes different. "steps" is the whole list in its order: a step that stays needs only its "id", one that changes its "id" and the changed fields, and one that is left out is removed.',
      }),
    ),
    why: Schema.optionalKey(
      Schema.String.check(Schema.isMaxLength(1000)).annotate({
        description: "What it is for, in one or two sentences. The person reads it as your words.",
      }),
    ),
  }),
  success: Schema.Struct({ answer: Schema.String }),
  failure: OrchestratorMcpFailure,
  failureMode: "return",
  dependencies: [
    McpInvocationContext.McpInvocationContext,
    ThreadManagement.ThreadManagementService,
    ProviderRegistry.ProviderRegistry,
    WorkflowProposing,
  ],
})
  .annotate(Tool.Title, "Propose a change of the workflow")
  .annotate(Tool.Meta, { "anthropic/alwaysLoad": true })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.OpenWorld, false)
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients);

/** All that an agent can do in the chat about a workflow. */
export const WorkflowChatToolkit = Toolkit.make(
  StateTool,
  StepTool,
  StepChatTool,
  DrawingTool,
  FilesTool,
  FileTool,
  ProposeTool,
);

const failed = (message: string) =>
  new OrchestratorMcpFailure({ code: "invalid_request", message });
const asFailed = ({ message, nextAction }: CallError) => failed(`${message} ${nextAction}`);

/** The chat that calls. It comes from the key of the agent, never from what it says. */
const callingChat = Effect.gen(function* () {
  const { thread } = yield* McpInvocationContext.McpInvocationContext;
  return thread ?? (yield* failed("Only an agent in a chat can use this."));
});

type Look<How> = (
  read: WorkflowReading["Service"],
) => (chatId: string, how: How) => Effect.Effect<string, CallError>;

/** Reads for the chat that calls. */
const forCaller = <Input, How>(look: Look<How>, howOf: (input: Input) => How) =>
  McpToolAccess.readsAsCaller(
    Effect.fn("workflowTools.read")(function* (input: Input) {
      const { threadId } = yield* callingChat;
      const read = look(yield* WorkflowReading);
      return { answer: yield* read(threadId, howOf(input)).pipe(Effect.mapError(asFailed)) };
    }),
  );

const propose = Effect.fn("workflowTools.propose")(function* ({
  workflow,
  why = "",
}: {
  readonly workflow?: Readonly<Record<string, unknown>>;
  readonly why?: string;
}) {
  const { threadId, providerInstanceId } = yield* callingChat;
  const proposing = yield* WorkflowProposing;
  if (workflow === undefined) {
    return { answer: yield* proposing.guide(threadId).pipe(Effect.mapError(asFailed)) };
  }
  const agent = yield* agentOf(providerInstanceId);
  if (agent === "unknown") return yield* failed("No drawing knows an agent like you.");
  const change = { agent, workflow, why };
  return { answer: yield* proposing.propose(threadId, change).pipe(Effect.mapError(asFailed)) };
});

interface OnPath {
  readonly path?: PathName;
  readonly part?: number;
}
const same = <How>(how: How) => how;

/** Answers these tools, always about the work of the chat that calls. */
export const layerWorkflowTools = McpToolAccess.toLayer(WorkflowChatToolkit, {
  workflow_state: forCaller((read) => read.state, same<{ readonly part?: number }>),
  workflow_step: forCaller(
    (read) => read.step,
    ({ step, ...how }: OnPath & { readonly step: string }) => ({ stepId: step, ...how }),
  ),
  workflow_step_chat: forCaller(
    (read) => read.stepChat,
    ({ step, ...how }: OnPath & { readonly step?: string }) =>
      step === undefined ? how : { stepId: step, ...how },
  ),
  workflow_drawing: forCaller((read) => read.drawing, same<OnPath>),
  workflow_files: forCaller((read) => read.files, same<OnPath>),
  workflow_file: forCaller(
    (read) => read.file,
    same<{ readonly file?: string; readonly part?: number }>,
  ),
  propose_change: McpToolAccess.actsAsCaller(propose),
});

/**
 * Whether an agent is given this at all: in the chat about a workflow only these tools are there, and
 * everywhere else they are not. What is not there can also not be called.
 */
export const isThere = Effect.fn("workflowTools.isThere")(function* (method: string, name: string) {
  const caller = yield* Effect.serviceOption(McpInvocationContext.McpInvocationContext);
  // Nobody knows who asks. It could be such a chat.
  if (Option.isNone(caller)) return false;
  const chatId = caller.value.thread?.threadId;
  if (chatId === undefined || !isWorkflowChat(chatId)) return !workflowTools.has(name);
  return (method === "tools/list" || method === "tools/call") && workflowTools.has(name);
});
