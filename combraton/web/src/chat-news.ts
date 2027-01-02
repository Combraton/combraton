// What the app tells our screens about a chat that they do not show.

/** Something in a chat that went wrong. */
export interface ChatProblem {
  /** A command that failed, a file change that did not happen, something said, or work cut off. */
  readonly kind: "command" | "change" | "told" | "unfinished";
  /** The command, the file, what was said, or what was cut off. */
  readonly subject: string;
  /** How a failed command ended, when the agent says so. */
  readonly exitCode: number | null;
  /** What the failed command printed, or `null` when no command was it. */
  readonly output: string | null;
  /** When a usage limit ends, if the agent said so. */
  readonly resetsAt: string | null;
}

/** One message of the person to a chat, with all that its agent does for it. */
export interface ChatTurn {
  readonly id: string;
  /** The agent has ended it, or was stopped. */
  readonly isOver: boolean;
}
