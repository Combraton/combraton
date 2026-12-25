import type { CanUseTool } from "@anthropic-ai/claude-agent-sdk";
import { describe, expect, it } from "@effect/vitest";
import { RuntimeRequestId } from "@combraton-base/contracts";

import { keepClaudeCommand, keepFolder, withMoreOfClaude } from "./claudeCommands.ts";
import { mayAlsoOf, promptOf, wholeCommandOf } from "./wholeCommands.ts";

/** With a field that a later version could send. */
type Options = Parameters<CanUseTool>[2] & { readonly sandbox?: boolean };

const command = "npm run db:migrate";
const folder = "/a project é/runs/run-1";
const signal = new AbortController().signal;
let count = 0;

/** The hook that Claude Code calls before a tool runs, also before it asks. */
const hook = (toolUseID: string, cwd: string, tool = "Bash") =>
  keepFolder(
    {
      hook_event_name: "PreToolUse",
      session_id: "session-1",
      transcript_path: "/transcript.jsonl",
      cwd,
      tool_name: tool,
      tool_input: { command },
      tool_use_id: toolUseID,
    },
    toolUseID,
    { signal },
  );

const asks = (input: Record<string, unknown> = {}, options: Partial<Options> = {}) => {
  const requestId = RuntimeRequestId.make(`request-${(count += 1)}`);
  const toolUseID = `tool-${count}`;
  void hook(toolUseID, folder);
  const all = { signal, requestId: "control-1", toolUseID, ...options };
  keepClaudeCommand(requestId, "Bash", { command, ...input }, all);
  return requestId;
};
const whole = { command, folder, hasReason: false };

describe("a command that Claude Code asks about", () => {
  it("is known as a whole, with the folder that the hook named", () => {
    expect(wholeCommandOf(asks(), command)).toEqual(whole);
  });

  it("is the same one whatever it says about it, and however long it may take", () => {
    // The model words the description anew each time.
    expect(wholeCommandOf(asks({ description: "Change the database" }), command)).toEqual(whole);
    expect(wholeCommandOf(asks({ timeout: 60_000 }), command)).toEqual(whole);
    const off = { run_in_background: false, dangerouslyDisableSandbox: false };
    expect(wholeCommandOf(asks(off), command)).toEqual(whole);
  });

  it("is the same one when the question names fields without a value", () => {
    const options = { title: "Claude wants to run it", displayName: "Bash", suggestions: [] };
    const empty = { defaultToNo: false, suppressAlwaysAllowRule: false };
    const none = Object.fromEntries(["blockedPath", "agentID"].map((name) => [name, undefined]));
    expect(wholeCommandOf(asks({}, { ...options, ...empty, ...none }), command)).toEqual(whole);
  });

  it("is another one when only one of them came with a reason", () => {
    const why = asks({}, { decisionReason: "This command requires approval" });
    expect(wholeCommandOf(why, command)).toEqual({ ...whole, hasReason: true });
  });

  it.each<[string, Record<string, unknown>]>([
    ["runs without the sandbox", { dangerouslyDisableSandbox: true }],
    ["goes on in the background", { run_in_background: true }],
    ["has a field that nobody here knows", { sandbox: false }],
    ["is no text", { command: ["ls"] }],
    ["is blank", { command: " \n" }],
    ["has a sign that cannot be seen", { command: `${command}\u200b` }],
  ])("is not known as a whole when it %s", (_, input) => {
    const shown = String({ command, ...input }.command);
    expect(wholeCommandOf(asks(input), shown)).toBeUndefined();
  });

  it.each<[string, Partial<Options>]>([
    ["wants no as the first answer", { defaultToNo: true }],
    ["allows no answer for later", { suppressAlwaysAllowRule: true }],
    ["is about a place outside", { blockedPath: "/etc" }],
    ["comes from a rule of the person", { matchedAskRule: { source: "user", toolName: "Bash" } }],
    ["comes from a helper of the agent", { agentID: "agent-1" }],
    ["has a field that nobody here knows", { sandbox: false }],
  ])("is not known as a whole when its question %s", (_, options) => {
    expect(wholeCommandOf(asks({}, options), command)).toBeUndefined();
  });

  it("is not known as a whole without its folder, and a folder counts for one question", () => {
    const keep = (toolUseID: string, tool = "Bash") => {
      const requestId = RuntimeRequestId.make(`request-${(count += 1)}`);
      keepClaudeCommand(requestId, tool, { command }, { signal, requestId: "c", toolUseID });
      return wholeCommandOf(requestId, command);
    };
    expect(keep("no hook")).toBeUndefined();
    void hook("one", folder);
    expect(keep("one")).toEqual(whole);
    expect(keep("one")).toBeUndefined();
    void hook("other tool", folder, "Monitor");
    expect(keep("other tool", "Monitor")).toBeUndefined();
  });

  it("is not known as a whole when the chat shows another text", () => {
    expect(wholeCommandOf(asks(), command.slice(0, -2))).toBeUndefined();
  });

  it("says in the chat what it wants more, and our own panel gets the text without that", () => {
    const input = { dangerouslyDisableSandbox: true, sandbox: "none" };
    const inChat = withMoreOfClaude(command, "Bash", { command, ...input });
    expect(inChat).toBe(
      `${command}\n\nIf you allow this, the agent may also:\n- run without the sandbox\n- do something more that Combraton cannot name.`,
    );
    const requestId = asks(input);
    expect(mayAlsoOf(requestId)).toHaveLength(2);
    expect(promptOf(requestId, inChat)).toBe(command);
    expect(withMoreOfClaude(command, "Bash", { command })).toBe(command);
    expect(withMoreOfClaude("Read a", "Read", { file_path: "a" })).toBe("Read a");
  });

  it("lets the hook decide nothing", async () => {
    expect(await hook("tool", folder)).toEqual({ continue: true });
  });

  it("forgets a folder when many came after it", () => {
    void hook("first", folder);
    for (let index = 0; index < 500; index += 1) void hook(`later-${index}`, folder);
    const requestId = RuntimeRequestId.make("request-first");
    const options = { signal, requestId: "c", toolUseID: "first" };
    keepClaudeCommand(requestId, "Bash", { command }, options);
    expect(wholeCommandOf(requestId, command)).toBeUndefined();
  });
});
