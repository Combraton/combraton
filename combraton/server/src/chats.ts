import type { AgentId } from "@combraton/drawing";
import type { ChatPoint, RunnerError } from "@combraton/runner";
import * as Context from "effect/Context";
import type * as Effect from "effect/Effect";
import type * as Stream from "effect/Stream";

/** What a run has to know of a chat before it goes on from there. */
export interface ChatNow {
  /** `null` is an agent that no drawing can use. */
  readonly agent: AgentId | null;
  /** The last answer of its agent. Empty when it has none yet. */
  readonly said: string;
  /** Whether it works in the project's own folder, and not in one beside it. */
  readonly isInProject: boolean;
  /** Where its conversation stands, so that a copy ends there. */
  readonly point: ChatPoint;
}

/** Something that the person wrote in a chat. */
export interface SaidInChat {
  readonly at: string;
  /** `null` when nobody can tell what counts: an agent asked something, or it was rolled back. */
  readonly text: string | null;
  /** The names of the files and pictures that came with it. Left out when there are none. */
  readonly files?: readonly string[];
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
    /** All that the person wrote in this chat, also when it was deleted. */
    readonly personSaid: (chatId: string) => Effect.Effect<readonly SaidInChat[], RunnerError>;
    /**
     * Whether an agent works in this chat now, or will in a moment. Not in one that was deleted. It
     * says yes when nobody can tell, because then the files of the chat must stay.
     */
    readonly isAtWork: (chatId: string) => Effect.Effect<boolean>;
    /** Fails with "notFound" when the chat was deleted. */
    readonly look: (chatId: string) => Effect.Effect<ChatNow, RunnerError>;
    /** What this chat is called now. `null` when it was deleted. */
    readonly nameOf: (chatId: string) => Effect.Effect<string | null, RunnerError>;
    /** The id of the message with which the work of this key began, by `keyOf` of the runner. */
    readonly messageOf: (key: string) => Effect.Effect<string, RunnerError>;
    /** Whether a copied chat could not be copied, and its agent got a text about it instead. */
    readonly cameAsText: (chatId: string) => Effect.Effect<boolean, RunnerError>;
    /**
     * What the agent of this chat does, from now on and in the words of its log: "Editing login.ts".
     * `null` when it does nothing that has words.
     */
    readonly doing: (chatId: string) => Stream.Stream<string | null, RunnerError>;
  }
>()("@combraton/server/chats") {}
