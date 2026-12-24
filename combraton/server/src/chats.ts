import type { AgentId } from "@combraton/drawing";
import type { RunnerError, SavePoint } from "@combraton/runner";
import * as Context from "effect/Context";
import type * as Effect from "effect/Effect";

/** What a run has to know of a chat before it goes on from there. */
export interface ChatNow {
  /** `null` is an agent that no drawing can use. */
  readonly agent: AgentId | null;
  /** The last answer of its agent. Empty when it has none yet. */
  readonly said: string;
  /** Whether it works in the project's own folder, and not in one beside it. */
  readonly isInProject: boolean;
  /** Where its conversation stands, so that a copy ends there. */
  readonly point: SavePoint;
}

/** The chats of the app, as far as only the app knows about them. The app's server provides it. */
export class Chats extends Context.Service<
  Chats,
  {
    /**
     * Whether anybody but the app itself wrote in this chat. Not in one that was deleted. It says yes
     * when nobody can tell, because what a person asked for there must stay.
     */
    readonly personWrote: (chatId: string) => Effect.Effect<boolean>;
    /**
     * Whether an agent works in this chat now, or will in a moment. Not in one that was deleted. It
     * says yes when nobody can tell, because then the files of the chat must stay.
     */
    readonly isAtWork: (chatId: string) => Effect.Effect<boolean>;
    /** Fails with "notFound" when the chat was deleted. */
    readonly look: (chatId: string) => Effect.Effect<ChatNow, RunnerError>;
    /** Whether a copied chat could not be copied, and its agent got a text about it instead. */
    readonly cameAsText: (chatId: string) => Effect.Effect<boolean, RunnerError>;
  }
>()("@combraton/server/chats") {}
