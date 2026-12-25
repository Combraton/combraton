// The commands that Codex asks about, as it sent them. A chat keeps only a text for the person, and the
// command and its folder cannot be told apart in it for sure.
import { replaceUnseen } from "@combraton/drawing";
import type { WholeCommand } from "@combraton/runner";
import type { RuntimeRequestId } from "@combraton-base/contracts";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

const isNothing = Schema.optionalKey(Schema.Null);
const changesNothing = Schema.optionalKey(Schema.Unknown);

// All that a request may hold when it asks for a command in a folder of this computer and for no more.
// A field that is not here may ask for more, so with it the command is not known as a whole.
const OnlyACommand = Schema.Struct({
  command: Schema.String,
  cwd: Schema.String,
  kind: Schema.optionalKey(Schema.Literal("command")),
  environmentId: Schema.optionalKey(Schema.NullOr(Schema.Literal("local"))),
  // More files or network for this command, a part of a command, and a way to the network.
  additionalPermissions: isNothing,
  approvalId: isNothing,
  networkApprovalContext: isNothing,
  proposedNetworkPolicyAmendments: isNothing,
  // Where it was asked, words for the person, and the answers that Codex offers.
  threadId: changesNothing,
  turnId: changesNothing,
  itemId: changesNothing,
  startedAtMs: changesNothing,
  reason: changesNothing,
  commandActions: changesNothing,
  proposedExecpolicyAmendment: changesNothing,
  availableDecisions: changesNothing,
});
const readOnlyACommand = Schema.decodeUnknownOption(OnlyACommand, { onExcessProperty: "error" });

// They live only as long as the app. After a restart the person is asked, which is always safe.
const known = new Map<string, WholeCommand>();
const MOST = 500;

const hidesNothing = (text: string) =>
  text.trim() !== "" && replaceUnseen(text, { anySpace: false }, () => "") === text;

/**
 * Keeps a command that is known as a whole. `sent` is the request as Codex sent it, before anything
 * was left out of it, so that a wish for more than this command never goes unseen.
 */
export function keepWholeCommand(requestId: RuntimeRequestId, sent: unknown): void {
  // An id that is used again must not keep the command of the request before it.
  known.delete(requestId);
  const asked = Option.getOrNull(readOnlyACommand(sent));
  if (asked === null) return;
  const { command, cwd } = asked;
  if (!hidesNothing(command) || !hidesNothing(cwd)) return;
  known.set(requestId, { command, folder: cwd });
  const oldest = known.keys().next().value;
  if (known.size > MOST && oldest !== undefined) known.delete(oldest);
}

/** The command of a request, if the text that the person sees shows exactly this and no more. */
export function wholeCommandOf(requestId: string, shown: string): WholeCommand | undefined {
  const whole = known.get(requestId);
  if (whole === undefined) return undefined;
  return shown === `${whole.command}\ncwd ${whole.folder}` ? whole : undefined;
}
