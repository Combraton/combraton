// The commands that Claude Code asks about. Its question does not say in which folder a command runs,
// so a hook that comes before every question keeps that.
import type { CanUseTool, HookCallback } from "@anthropic-ai/claude-agent-sdk";
import type { RuntimeRequestId } from "@combraton-base/contracts";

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

function mayAlsoIn(toolName: string, input: ToolInput): readonly string[] {
  if (toolName !== "Bash") return [];
  const { dangerouslyDisableSandbox: isFree = false } = input;
  const known = [...ofInput.harmless, ...ofInput.switches];
  return [
    ...(isFree === false || isFree === null ? [] : ["run without the sandbox"]),
    ...(isPlain(input, { harmless: known, switches: [] }) ? [] : [somethingElse]),
  ];
}

/** The text of a question for the chat, with what it wants beyond its command. */
export const withMoreOfClaude = (shown: string, toolName: string, input: ToolInput): string =>
  inChat(shown, mayAlsoIn(toolName, input));

/** Keeps what a request is about, as Claude Code asked it. */
export function keepClaudeCommand(
  requestId: RuntimeRequestId,
  toolName: string,
  input: ToolInput,
  options: Options,
): void {
  const { toolUseID, decisionReason: reason } = options;
  const folder = folders.get(toolUseID);
  folders.delete(toolUseID);
  const { command } = input;
  const isWhole = toolName === "Bash" && isPlain(input, ofInput) && isPlain(options, ofQuestion);
  remember(requestId, {
    whole: isWhole ? asWhole({ command, folder, reason }) : undefined,
    shown: String(command),
    mayAlso: mayAlsoIn(toolName, input),
  });
}
