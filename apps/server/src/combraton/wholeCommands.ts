// The commands that agents ask about, as they sent them. A chat keeps only a text for the person: the
// command and its folder cannot be told apart in it for sure, and more rights are not in it at all.
// Here is what every agent needs, and how Codex sends it. `claudeCommands.ts` is for Claude Code.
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

/** What is known about a request. */
interface Asked {
  readonly whole: WholeCommand | undefined;
  /** The text that the person sees in the chat when it shows exactly this command and no more. */
  readonly shown: string;
  readonly mayAlso: readonly string[];
}
// They live only as long as the app. After a restart the person is asked, which is always safe.
const known = new Map<string, Asked>();
const MOST = 500;

/** Keeps a value as the newest one, and forgets the oldest when there are too many. */
export function keepNewest<Value>(all: Map<string, Value>, id: string, value: Value): void {
  // An id that is used again must not keep the place or the value of the one before it.
  all.delete(id);
  all.set(id, value);
  const oldest = all.keys().next().value;
  if (all.size > MOST && oldest !== undefined) all.delete(oldest);
}

/** Keeps what is known about a request. */
export const remember = (requestId: RuntimeRequestId, asked: Asked): void =>
  keepNewest(known, requestId, asked);

const hidesNothing = (text: string) =>
  text.trim() !== "" && replaceUnseen(text, { anySpace: false }, () => "") === text;

/** A command in its folder, if both are there and hide nothing from the person. */
export function asWhole(sent: {
  readonly command: unknown;
  readonly folder: unknown;
  readonly reason: string | null | undefined;
}): WholeCommand | undefined {
  const { command, folder, reason } = sent;
  if (typeof command !== "string" || typeof folder !== "string") return undefined;
  if (!hidesNothing(command) || !hidesNothing(folder)) return undefined;
  return { command, folder, hasReason: Boolean(reason?.trim()) };
}

/**
 * Keeps what a request is about. `sent` is the request as Codex sent it, before anything was left out
 * of it, so that a wish for more than this command never goes unseen.
 */
export function keepCommand(requestId: RuntimeRequestId, sent: unknown): void {
  const asked = Option.getOrUndefined(readOnlyACommand(sent));
  const whole = asked && asWhole({ ...asked, folder: asked.cwd, reason: asked.reason });
  const shown = whole ? `${whole.command}\ncwd ${whole.folder}` : "";
  remember(requestId, { whole, shown, mayAlso: moreRights(sent, fields) });
}

/** The command of a request, if the text that the person sees shows exactly this and no more. */
export function wholeCommandOf(requestId: string, shown: string): WholeCommand | undefined {
  const asked = known.get(requestId);
  return asked?.shown === shown ? asked.whole : undefined;
}

/** What a request wants beyond its command, in words for the person. Mostly nothing. */
export const mayAlsoOf = (requestId: string): readonly string[] =>
  known.get(requestId)?.mayAlso ?? [];

const inWords = (mayAlso: readonly string[]) =>
  [ifAllowed, ...mayAlso.map((one) => `- ${showSigns(one)}`)].join("\n");

/** The text of a request for the chat, with what it wants beyond its command. */
export const inChat = (shown: string, mayAlso: readonly string[]): string =>
  [shown, mayAlso.length === 0 ? "" : inWords(mayAlso)].filter(Boolean).join("\n\n");

/** The same for a request of Codex. `sent` as for `keepCommand`. */
export const withMayAlso = (shown: string | undefined, sent: unknown): string | null =>
  inChat(shown ?? "", moreRights(sent, fields)) || null;

/** The text of a request without what `mayAlsoOf` says, for a place that shows both. */
export function promptOf(requestId: string, shown: string): string {
  const mayAlso = mayAlsoOf(requestId);
  if (mayAlso.length === 0) return shown;
  const words = inWords(mayAlso);
  if (shown === words) return "";
  return shown.endsWith(`\n\n${words}`) ? shown.slice(0, -words.length - 2) : shown;
}
