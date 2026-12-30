// What the page knows of the chat about a whole workflow. The app reads it from its own chat and hands it
// over, so that the page draws it itself: with the names of the steps, and with nothing in it that acts.
import type { AgentId } from "@combraton/drawing";
import { isMessageOf } from "@combraton/drawing/workflow-chat";
import type { ComponentType, ReactNode } from "react";

import type { FoundName } from "./names.ts";

/** Something that the agent looked at for an answer, by the record of what it asked us for. */
export type LookedAt =
  | { readonly what: "state" | "drawing" | "files" }
  /** What a step was asked and gave, or what its agent said. Without a step it is the one that drew. */
  | { readonly what: "step" | "chat"; readonly stepId: string | null }
  | { readonly what: "file"; readonly path: string }
  /** A file or a folder, the record does not say which. `null` is the top folder of the project. */
  | { readonly what: "place"; readonly path: string | null };

/**
 * One line of the chat. `key` stays the same while its text grows. That of the person's words is the id of
 * their message, which has the id of the question in it.
 */
export type AskLine = { readonly key: string; readonly at: string } & (
  | {
      /** Only the person's own words, never what the app told the agent with them. */
      readonly who: "person";
      readonly text: string;
      /** The agent still answers something else, and comes to this after it. */
      readonly isWaiting: boolean;
    }
  | {
      readonly who: "agent";
      readonly agent: AgentId | "unknown";
      readonly text: string;
      /** The question that it answers. Lines of one answer have the same. */
      readonly answers: string | null;
      /** What it looked at, on the last line of an answer that is over. */
      readonly lookedAt: readonly LookedAt[];
    }
  /** Why there is no answer, or none to its end. */
  | { readonly who: "problem"; readonly text: string }
  /** The person stopped the answer. */
  | { readonly who: "stopped" }
);

/** The key of the newest words of the person among these lines, or `null` when there are none. */
export const newestOfPerson = (lines: readonly AskLine[]): string | null =>
  lines.findLast(({ who }) => who === "person")?.key ?? null;

/** Whether the question with this id stands among these lines. */
export const isInChat = (lines: readonly AskLine[], questionId: string): boolean =>
  lines.some(({ who, key }) => who === "person" && isMessageOf(key, questionId));

/** Whether there is no chat, or one without a line. While it is still read, nobody knows. */
export const isEmptyChat = (chat: AskChat | null): boolean =>
  chat === null || (chat.isLoaded && chat.lines.length === 0 && chat.earlier === null);

/** Who answers here now, with what they really work with. */
export interface Answerer {
  readonly agent: AgentId;
  readonly model: string | null;
  readonly effort: string | null;
}

/** The chat as it is now, and what the person can do with it besides asking. */
export interface AskChat {
  /** `false` until the app has read it. Then nothing may be said about what is in it. */
  readonly isLoaded: boolean;
  /** `false` while the server can have newer lines, such as after a lost connection. */
  readonly isUpToDate: boolean;
  /** The app could not read it the last time, although it has its connection. It tries again by itself. */
  readonly hasFailed: boolean;
  /** The oldest one first. */
  readonly lines: readonly AskLine[];
  /** `null` when every line is here. */
  readonly earlier: { readonly isLoading: boolean; readonly load: () => void } | null;
  /** `null` while nobody knows it. */
  readonly by: Answerer | null;
  /** Since when the agent answers, or `null` while it does not. */
  readonly answersSince: string | null;
  /** What it has looked at so far for the answer that is on its way. */
  readonly looksAt: readonly LookedAt[];
  /** Stops the answer that is on its way. Rejected with the reason when that did not work. */
  readonly stop: () => Promise<void>;
}

/** Hands the chat to `children`. `null` when there is none yet, or it was deleted. */
export type WorkflowChatOf = ComponentType<{
  readonly chatId: string | null;
  readonly children: (chat: AskChat | null) => ReactNode;
}>;

/** What of a text is drawn as something of ours: the names in it, outside code, and how each one looks. */
export interface OwnNames {
  /** The same function as long as the names are the same: what is read is kept with it. */
  readonly find: (text: string, isBold: boolean) => readonly FoundName[];
  readonly Name: ComponentType<{ readonly name: string }>;
}
