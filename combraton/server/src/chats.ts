import * as Context from "effect/Context";
import type * as Effect from "effect/Effect";

/** What our server has to know about the chats of the app. The app's server provides it. */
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
  }
>()("@combraton/server/chats") {}
