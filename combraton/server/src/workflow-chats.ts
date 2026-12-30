import type { AgentId } from "@combraton/drawing";
import type { RunnerError } from "@combraton/runner";
import * as Context from "effect/Context";
import type * as Effect from "effect/Effect";

/** Who answers in a chat. Without a model or an effort it is the usual one. */
export interface WhoAnswers {
  readonly agent: AgentId;
  readonly model: string | null;
  readonly effort?: string | undefined;
}

/** One question of the person in one chat. The id of its message is made from both. */
export interface QuestionInChat {
  readonly chatId: string;
  readonly questionId: string;
}

/** A chat about a whole workflow, before its first words. */
export interface NewWorkflowChat extends WhoAnswers, QuestionInChat {
  readonly projectId: string;
  /** The copy of the project that its agent may read. */
  readonly folder: string;
  readonly title: string;
  readonly text: string;
}

/** Something that was said or done in a chat. */
export interface ChatEntry {
  readonly at: string;
  /** "app" is what Combraton told the agent, and "action" is what the agent did. */
  readonly who: "person" | "app" | "agent" | "action";
  readonly text: string;
}

/**
 * The chats about whole workflows, as far as only the app can make and read them. The app's server
 * provides it. **Whoever provides it must see to it that the agent there can change nothing**: it
 * reads what other agents wrote, and that can try to give it orders.
 */
export class WorkflowChats extends Context.Service<
  WorkflowChats,
  {
    /** The id of such a chat. The app knows by it alone what may happen there. */
    readonly idOf: (key: string) => string;
    readonly begin: (chat: NewWorkflowChat) => Effect.Effect<void, RunnerError>;
    /** Writes the person's words. With `by`, another agent answers from now on. */
    readonly write: (
      message: QuestionInChat & { readonly text: string; readonly by: WhoAnswers | null },
    ) => Effect.Effect<void, RunnerError>;
    /** Whether this question was written into this chat, as its first words or later. */
    readonly has: (question: QuestionInChat) => Effect.Effect<boolean, RunnerError>;
    /** All that is in a chat, also in one of a step. Fails with "notFound" when it was deleted. */
    readonly entriesOf: (chatId: string) => Effect.Effect<readonly ChatEntry[], RunnerError>;
  }
>()("@combraton/server/workflow-chats/WorkflowChats") {}
