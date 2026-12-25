// The commands that Codex asks about, as it sent them. A chat keeps only a text for the person: the
// command and its folder cannot be told apart in it for sure, and more rights are not in it at all.
import { ifAllowed, replaceUnseen, showSigns } from "@combraton/drawing";
import type { WholeCommand } from "@combraton/runner";
import type { RuntimeRequestId } from "@combraton-base/contracts";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { moreRights } from "./moreRights.ts";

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
  reason: Schema.optionalKey(Schema.NullOr(Schema.String)),
  commandActions: changesNothing,
  proposedExecpolicyAmendment: changesNothing,
  availableDecisions: changesNothing,
});
const fields = Object.keys(OnlyACommand.fields);
const readOnlyACommand = Schema.decodeUnknownOption(OnlyACommand, { onExcessProperty: "error" });

// They live only as long as the app. After a restart the person is asked, which is always safe.
interface Asked {
  readonly whole: WholeCommand | undefined;
  readonly mayAlso: readonly string[];
}
const known = new Map<string, Asked>();
const MOST = 500;

const hidesNothing = (text: string) =>
  text.trim() !== "" && replaceUnseen(text, { anySpace: false }, () => "") === text;

function wholeOf(sent: unknown): WholeCommand | undefined {
  const asked = Option.getOrUndefined(readOnlyACommand(sent));
  if (asked === undefined) return undefined;
  const { command, cwd, reason } = asked;
  if (!hidesNothing(command) || !hidesNothing(cwd)) return undefined;
  return { command, folder: cwd, hasReason: Boolean(reason?.trim()) };
}

/**
 * Keeps what a request is about. `sent` is the request as Codex sent it, before anything was left out
 * of it, so that a wish for more than this command never goes unseen.
 */
export function keepCommand(requestId: RuntimeRequestId, sent: unknown): void {
  // An id that is used again must not keep the command of the request before it.
  known.delete(requestId);
  known.set(requestId, { whole: wholeOf(sent), mayAlso: moreRights(sent, fields) });
  const oldest = known.keys().next().value;
  if (known.size > MOST && oldest !== undefined) known.delete(oldest);
}

/** The command of a request, if the text that the person sees shows exactly this and no more. */
export function wholeCommandOf(requestId: string, shown: string): WholeCommand | undefined {
  const whole = known.get(requestId)?.whole;
  if (whole === undefined) return undefined;
  return shown === `${whole.command}\ncwd ${whole.folder}` ? whole : undefined;
}

/** What a request wants beyond its command, in words for the person. Mostly nothing. */
export const mayAlsoOf = (requestId: string): readonly string[] =>
  known.get(requestId)?.mayAlso ?? [];

const inWords = (mayAlso: readonly string[]) =>
  [ifAllowed, ...mayAlso.map((one) => `- ${showSigns(one)}`)].join("\n");

/** The text of a request for the chat, with what it wants beyond its command. `sent` as above. */
export function withMayAlso(shown: string | undefined, sent: unknown): string | null {
  const mayAlso = moreRights(sent, fields);
  if (mayAlso.length === 0) return shown ?? null;
  return [...(shown ? [shown] : []), inWords(mayAlso)].join("\n\n");
}

/** The text of a request without what `mayAlsoOf` says, for a place that shows both. */
export function promptOf(requestId: string, shown: string): string {
  const mayAlso = mayAlsoOf(requestId);
  if (mayAlso.length === 0) return shown;
  const words = inWords(mayAlso);
  if (shown === words) return "";
  return shown.endsWith(`\n\n${words}`) ? shown.slice(0, -words.length - 2) : shown;
}
