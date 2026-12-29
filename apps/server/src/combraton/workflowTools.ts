// The tools with which the agent in the chat about a workflow reads that work. They only read, and an
// agent in such a chat is given nothing else by our server.
import { OrchestratorMcpFailure } from "@combraton-base/contracts";
import { type CallError, PathName } from "@combraton/drawing/views";
import { WorkflowReading } from "@combraton/server";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { McpSchema, Tool, Toolkit } from "effect/ai";

import * as McpInvocationContext from "../mcp/McpInvocationContext.ts";
import * as McpToolAccess from "../mcp/McpToolAccess.ts";
import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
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

/** All that an agent can do in the chat about a workflow. */
export const WorkflowReadingToolkit = Toolkit.make(
  StateTool,
  StepTool,
  StepChatTool,
  DrawingTool,
  FilesTool,
);

const failed = (message: string) =>
  new OrchestratorMcpFailure({ code: "invalid_request", message });

type Look<How> = (
  read: WorkflowReading["Service"],
) => (chatId: string, how: How) => Effect.Effect<string, CallError>;

/** Reads for the chat that calls. Which chat that is comes from its key, never from the agent. */
const forCaller = <Input, How>(look: Look<How>, howOf: (input: Input) => How) =>
  McpToolAccess.readsAsCaller(
    Effect.fn("workflowTools.read")(function* (input: Input) {
      const { thread } = yield* McpInvocationContext.McpInvocationContext;
      if (thread === undefined) return yield* failed("Only an agent in a chat can use this.");
      const read = look(yield* WorkflowReading);
      const answer = yield* read(thread.threadId, howOf(input)).pipe(
        Effect.mapError(({ message, nextAction }) => failed(`${message} ${nextAction}`)),
      );
      return { answer };
    }),
  );

interface OnPath {
  readonly path?: PathName;
  readonly part?: number;
}
const same = <How>(how: How) => how;

/** Answers the five tools, always about the work of the chat that calls. */
export const layerWorkflowTools = McpToolAccess.toLayer(WorkflowReadingToolkit, {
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
});

/**
 * Whether an agent is given this at all: in the chat about a workflow only these five tools are there, and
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
