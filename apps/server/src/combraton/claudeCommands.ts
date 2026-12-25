// The commands that Claude Code asks about. Its question does not say in which folder a command runs,
// so a hook that comes before every question keeps that.
import type { CanUseTool, HookCallback, PermissionMode } from "@anthropic-ai/claude-agent-sdk";
import type { RuntimeRequestId } from "@combraton-base/contracts";
import * as Effect from "effect/Effect";

import { leadsInto } from "./folderLinks.ts";
import { somethingElse } from "./moreRights.ts";
import { asWhole, inChat, keepNewest, remember } from "./wholeCommands.ts";

type ToolInput = Parameters<CanUseTool>[1];
type Options = Parameters<CanUseTool>[2];

const folders = new Map<string, string>();

/** The hook that keeps the folder of a command, by the id of its tool. It decides nothing. */
export const keepFolder: HookCallback = (input) => {
  if (input.hook_event_name === "PreToolUse" && input.tool_name === "Bash") {
    keepNewest(folders, input.tool_use_id, input.cwd);
  }
  return Promise.resolve({ continue: true });
};

/** The chat in which it asks. */
interface Chat {
  /** The folder that the app gave to the chat. The folder of the hook follows a `cd` out of it. */
  readonly runFolder: string | null;
  /** The mode in which Claude Code really runs. */
  readonly mode: PermissionMode;
}

interface Fields {
  /** These say nothing about what the command does, or are read on their own. */
  readonly harmless: readonly string[];
  /** These ask for more when they are on. */
  readonly switches: readonly string[];
}
const ofInput: Fields = {
  harmless: ["command", "description", "timeout"],
  switches: ["run_in_background", "dangerouslyDisableSandbox"],
};
// `matchedAskRule` is not here: with it the person has set that they want to be asked.
const ofQuestion: Fields = {
  harmless: [
    "signal",
    "requestId",
    "toolUseID",
    "suggestions",
    "title",
    "displayName",
    "description",
    "decisionReason",
    "decisionReasonType",
    "blockedPath",
  ],
  switches: ["defaultToNo", "suppressAlwaysAllowRule"],
};

// A field that is not in the lists may ask for more, so with it the command is not known as a whole.
const isPlain = (sent: object, { harmless, switches }: Fields) =>
  Object.entries(sent).every(
    ([name, value]) =>
      value === undefined ||
      value === null ||
      harmless.includes(name) ||
      (value === false && switches.includes(name)),
  );

/** The reason that Claude Code gives when it asks only because it asks for every command. */
export const plainReason = "This command requires approval";

/**
 * Whether Claude Code asks only because it asks for every command. In the mode "auto" it asks for what
 * its checker or a rule stopped, and for `a && b` it does not name a rule that stopped one part.
 */
const isPlainQuestion = Effect.fnUntraced(function* (options: Options, chat: Chat) {
  const { blockedPath: place, decisionReason: reason } = options;
  // The SDK passes the kind on, but its type does not name it.
  const kind: unknown = Reflect.get(options, "decisionReasonType");
  const isAboutPlace = reason === undefined && kind === undefined && place !== undefined;
  const isUsual = isAboutPlace || (reason === plainReason && kind === "other");
  if (chat.mode !== "default" || !isUsual || !isPlain(options, ofQuestion)) return false;
  if (place === undefined) return true;
  const { runFolder } = chat;
  if (runFolder === null) return false;
  return yield* Effect.tryPromise({
    try: () => leadsInto(runFolder, place),
    catch: () => "Nobody can tell where it is.",
    // A disk that does not answer must not keep the question from the person.
  }).pipe(
    Effect.timeout("2 seconds"),
    Effect.orElseSucceed(() => false),
  );
});

function mayAlsoIn(toolName: string, input: ToolInput): readonly string[] {
  if (toolName !== "Bash" && toolName !== "PowerShell") return [];
  const isOn = (name: string) => ![undefined, null, false].some((off) => off === input[name]);
  const known = [...ofInput.harmless, ...ofInput.switches];
  return [
    ...(isOn("run_in_background") ? ["go on in the background"] : []),
    ...(isOn("dangerouslyDisableSandbox") ? ["run without the sandbox"] : []),
    ...(isPlain(input, { harmless: known, switches: [] }) ? [] : [somethingElse]),
  ];
}

/** The text of a question for the chat, with what it wants beyond its command. */
export const withMoreOfClaude = (shown: string, toolName: string, input: ToolInput): string =>
  inChat(shown, mayAlsoIn(toolName, input));

/** Keeps what a request is about, as Claude Code asked it. */
export const keepClaudeCommand = Effect.fn("combraton.keepClaudeCommand")(function* (
  requestId: RuntimeRequestId,
  asked: Chat & {
    readonly toolName: string;
    readonly toolInput: ToolInput;
    readonly options: Options;
  },
) {
  const { toolName, toolInput, options } = asked;
  const { toolUseID, decisionReason: reason } = options;
  const folder = folders.get(toolUseID);
  folders.delete(toolUseID);
  const { command } = toolInput;
  const isWhole =
    toolName === "Bash" && isPlain(toolInput, ofInput) && (yield* isPlainQuestion(options, asked));
  remember(requestId, {
    whole: isWhole ? asWhole({ command, folder, reason }) : undefined,
    shown: String(command),
    mayAlso: mayAlsoIn(toolName, toolInput),
  });
});
