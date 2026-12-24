import { T3DataFolderRefusedError } from "@combraton-base/shared/devHome";
import * as Cause from "effect/Cause";
import * as Schema from "effect/Schema";

const isRefusedFolder = Schema.is(T3DataFolderRefusedError);

/**
 * The sentence a command prints, without a stack trace, when a refused folder is all that went
 * wrong. Nothing when something else failed too: then the whole cause has to be seen.
 */
export const refusalSentence = (cause: Cause.Cause<unknown>): string | undefined => {
  const error = Cause.squash(cause);
  // Interrupting the rest of the command is how it stops, not a second failure.
  const failures = cause.reasons.filter((reason) => !Cause.isInterruptReason(reason));
  return failures.length === 1 && isRefusedFolder(error) ? error.message : undefined;
};
