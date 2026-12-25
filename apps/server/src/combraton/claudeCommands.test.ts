import type { CanUseTool, PermissionMode } from "@anthropic-ai/claude-agent-sdk";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import { RuntimeRequestId } from "@combraton-base/contracts";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";

import { keepClaudeCommand, keepFolder, plainReason, withMoreOfClaude } from "./claudeCommands.ts";
import { mayAlsoOf, promptOf, wholeCommandOf } from "./wholeCommands.ts";

type Options = Parameters<CanUseTool>[2];

const command = "npm run db:migrate";
const folder = "/a project é/runs/run-1";
const whole = { command, folder, hasReason: true };
const plain = { decisionReason: plainReason, decisionReasonType: "other" };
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

/** Asks without the hook. */
const keep = Effect.fnUntraced(function* (
  toolUseID: string,
  input: Record<string, unknown> = {},
  /** All that a question can bring, also what the type of the SDK does not name. */
  fields: Record<string, unknown> = {},
  chat: { readonly runFolder?: string; readonly mode?: PermissionMode; toolName?: string } = {},
) {
  const requestId = RuntimeRequestId.make(`request-${(count += 1)}`);
  const options: Options = { signal, requestId: "control-1", toolUseID };
  // Without a place or a reason of its own a question comes with the usual sentence.
  const isUsual = !("blockedPath" in fields) && !("decisionReasonType" in fields);
  Object.assign(options, isUsual ? plain : {}, fields);
  const toolInput = { command, ...input };
  const usual = { toolName: "Bash", runFolder: folder, mode: "default" } as const;
  yield* keepClaudeCommand(requestId, { ...usual, ...chat, toolInput, options });
  return requestId;
});

const asks = Effect.fnUntraced(function* (
  input: Record<string, unknown> = {},
  fields: Record<string, unknown> = {},
  runFolder = folder,
) {
  const toolUseID = `tool-${(count += 1)}`;
  yield* Effect.promise(() => hook(toolUseID, runFolder));
  return yield* keep(toolUseID, input, fields, { runFolder });
});
const isKnown = Effect.fnUntraced(function* (...question: Parameters<typeof asks>) {
  return wholeCommandOf(yield* asks(...question), command) !== undefined;
});

const makeFolder = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const home = yield* fs.realPath(yield* fs.makeTempDirectoryScoped({ prefix: "a run é " }));
  const top = `${home}/run`;
  yield* fs.makeDirectory(`${top}/src`, { recursive: true });
  yield* fs.writeFileString(`${top}/a.txt`, "");
  yield* fs.makeDirectory(`${home}/run-2`);
  yield* fs.symlink(`${home}/run-2`, `${top}/out`);
  yield* fs.symlink(`${home}/not there`, `${top}/later`);
  yield* fs.symlink(top, `${home}/same`);
  return { home, top };
});
// What the real Claude Code gave in its mode "default" on 25 December 2026. The folder of the run is /p.
const knownAsked = `
touch a.txt               {"blockedPath":"/p/a.txt"}
npm test                  {"decisionReason":"This command requires approval","decisionReasonType":"other"}
git init -q .             {"decisionReason":"This command requires approval","decisionReasonType":"other"}
git add -A                {"decisionReason":"This command requires approval","decisionReasonType":"other"}
node -e "console.log(1)"  {"decisionReason":"This command requires approval","decisionReasonType":"other"}
npm test > out.txt 2>&1   {"blockedPath":"/p/out.txt"}
rm a.txt                  {"blockedPath":"/p/a.txt"}`;
// A rule of the person asks for "npm test" from the second to the fourth, which does not name it. Then a hook.
const alwaysAsked = `
cd . && npm test            {"decisionReasonType":"subcommandResults"}
npm test                    {"decisionReasonType":"rule","serverPolicyAskOnly":false}
cd . && npm test            {"decisionReasonType":"rule","serverPolicyAskOnly":false}
npm run other && npm test   {"decisionReasonType":"subcommandResults"}
npm test                    {"decisionReason":"Mine: ask me","decisionReasonType":"hook"}`;

const linesOf = (text: string) => text.trim().split("\n");
/** Asks what such a line says, with the real folder of a run for /p. */
const askedInRun = Effect.fnUntraced(function* (line: string) {
  const { top } = yield* makeFolder;
  const [real = "", sent = ""] = line.split(/ {2,}(?=\{)/);
  const fields: Record<string, unknown> = JSON.parse(sent.replace("/p/", `${top}/`));
  const found = wholeCommandOf(yield* asks({ command: real }, fields, top), real);
  return { found, asked: { command: real, folder: top, hasReason: "decisionReason" in fields } };
});

describe("what the real Claude Code asked", () => {
  it.effect.each(linesOf(knownAsked))("is known as a whole: %s", (line) =>
    Effect.gen(function* () {
      const { found, asked } = yield* askedInRun(line);
      expect(found).toEqual(asked);
    }).pipe(Effect.provide(NodeServices.layer)),
  );

  it.effect.each(linesOf(alwaysAsked))("is asked each time: %s", (line) =>
    Effect.gen(function* () {
      expect((yield* askedInRun(line)).found).toBeUndefined();
    }).pipe(Effect.provide(NodeServices.layer)),
  );
});

describe("a command that Claude Code asks about", () => {
  it.effect("is the same one whatever it says about it, and however long it may take", () =>
    Effect.gen(function* () {
      const off = { run_in_background: false, dangerouslyDisableSandbox: false };
      // The model words the description anew each time.
      for (const input of [{}, { description: "Change the database" }, { timeout: 60_000 }, off]) {
        expect(wholeCommandOf(yield* asks(input), command)).toEqual(whole);
      }
    }),
  );

  it.effect("is the same one when the question names fields without a value", () =>
    Effect.gen(function* () {
      const words = { title: "Claude wants to run it", displayName: "Bash", suggestions: [] };
      const off = { defaultToNo: false, suppressAlwaysAllowRule: false };
      const none = { blockedPath: undefined, agentID: undefined, matchedAskRule: undefined };
      expect(yield* isKnown({}, { ...plain, ...words, ...off, ...none })).toBe(true);
    }),
  );

  it.effect.each<[string, Record<string, unknown>]>([
    ["runs without the sandbox", { dangerouslyDisableSandbox: true }],
    ["goes on in the background", { run_in_background: true }],
    ["has a field that nobody here knows", { sandbox: false }],
    ["is no text", { command: ["ls"] }],
    ["is blank", { command: " \n" }],
    ["has a sign that cannot be seen", { command: `${command}\u200b` }],
  ])("is not known as a whole when it %s", ([, input]) =>
    Effect.gen(function* () {
      const shown = String({ command, ...input }.command);
      expect(wholeCommandOf(yield* asks(input), shown)).toBeUndefined();
    }),
  );

  it.effect.each<[string, Record<string, unknown>]>([
    ["wants no as the first answer", { defaultToNo: true }],
    ["allows no answer for later", { suppressAlwaysAllowRule: true }],
    ["comes from a rule of the person", { matchedAskRule: { source: "user", toolName: "Bash" } }],
    ["comes from a helper of the agent", { agentID: "agent-1" }],
    ["has a code for its reason", { decisionReasonCode: "a-code" }],
    ["wants the person at the card", { requiresUserInteraction: true }],
    ["comes from a server that only asks", { serverPolicyAskOnly: true }],
    ["has a field that nobody here knows", { sandbox: false }],
  ])("is not known as a whole when its question %s", ([, fields]) =>
    Effect.gen(function* () {
      expect(yield* isKnown({}, fields)).toBe(false);
    }),
  );

  it.effect.each<[string, Record<string, unknown>]>([
    ["nothing at all", {}],
    ["a reason without a kind", { decisionReason: plainReason }],
    ["a kind without a reason", { decisionReasonType: "other" }],
    ["a warning", { decisionReason: "Dangerous rm", decisionReasonType: "other" }],
    ["more words", { decisionReason: `${plainReason}. Look`, decisionReasonType: "other" }],
    ...[
      "rule",
      "mode",
      "hook",
      "classifier",
      "safetyCheck",
      "subcommandResults",
      "workingDir",
      "sandboxOverride",
      "permissionPromptTool",
      "asyncAgent",
      "a new word",
    ].map((kind): [string, Record<string, unknown>] => [
      `the kind ${kind}`,
      { decisionReason: plainReason, decisionReasonType: kind },
    ]),
  ])("is not known as a whole when its question gives %s", ([, fields]) =>
    Effect.gen(function* () {
      const { top } = yield* makeFolder;
      const none = { decisionReason: undefined, decisionReasonType: undefined };
      expect(yield* isKnown({}, { ...none, ...fields }, top)).toBe(false);
      if (Object.keys(fields).length === 0) return;
      const blockedPath = `${top}/a.txt`;
      expect(yield* isKnown({}, { ...none, ...fields, blockedPath }, top)).toBe(false);
    }).pipe(Effect.provide(NodeServices.layer)),
  );

  it.effect.each(["auto", "acceptEdits", "plan", "dontAsk", "bypassPermissions"] as const)(
    "is not known as a whole in the mode %s, where a checker or a rule stopped it",
    (mode) =>
      Effect.gen(function* () {
        yield* Effect.promise(() => hook(mode, folder));
        expect(wholeCommandOf(yield* keep(mode, {}, {}, { mode }), command)).toBeUndefined();
      }),
  );

  it.effect.each<[string, boolean]>([
    ["run", true],
    ["run/src/new/deep.txt", true],
    ["same/a.txt", true],
    ["run-2/a.txt", false],
    ["run/out/a.txt", false],
    ["run/out/new/deep.txt", false],
    ["run/later", false],
    ["run/later/a.txt", false],
    ["run/out/../a.txt", false],
    ["", false],
  ])("that is about the place %s: %s", ([place, known]) =>
    Effect.gen(function* () {
      const { home, top } = yield* makeFolder;
      expect(yield* isKnown({}, { blockedPath: `${home}/${place}` }, top)).toBe(known);
      // The folder of the run can be named over a link too.
      expect(yield* isKnown({}, { blockedPath: `${home}/${place}` }, `${home}/same`)).toBe(known);
    }).pipe(Effect.provide(NodeServices.layer)),
  );

  it.effect("is not known as a whole when nobody can tell where its place is", () =>
    Effect.gen(function* () {
      const { top } = yield* makeFolder;
      expect(yield* isKnown({}, { blockedPath: "a.txt" }, top)).toBe(false);
      expect(yield* isKnown({}, { blockedPath: `${folder}/a.txt` })).toBe(false);
      expect(yield* isKnown({}, { blockedPath: `${top}/a\0.txt` }, top)).toBe(false);
    }).pipe(Effect.provide(NodeServices.layer)),
  );

  it.effect("is not known as a whole without its folder, and a folder counts only once", () =>
    Effect.gen(function* () {
      const found = (toolUseID: string, toolName = "Bash") =>
        Effect.map(keep(toolUseID, {}, {}, { toolName }), (id) => wholeCommandOf(id, command));
      expect(yield* found("no hook")).toBeUndefined();
      yield* Effect.promise(() => hook("one", folder));
      expect(yield* found("one")).toEqual(whole);
      expect(yield* found("one")).toBeUndefined();
      yield* Effect.promise(() => hook("other tool", folder, "Monitor"));
      expect(yield* found("other tool", "Monitor")).toBeUndefined();
    }),
  );

  it.effect("is not known as a whole when the chat shows another text", () =>
    Effect.gen(function* () {
      expect(wholeCommandOf(yield* asks(), command.slice(0, -2))).toBeUndefined();
    }),
  );

  it("says that it goes on in the background, and the same for PowerShell", () => {
    const more = `${command}\n\nIf you allow this, the agent may also:\n- `;
    const later = { command, run_in_background: true };
    const free = { command, dangerouslyDisableSandbox: true };
    for (const tool of ["Bash", "PowerShell"]) {
      expect(withMoreOfClaude(command, tool, later)).toBe(`${more}go on in the background`);
      expect(withMoreOfClaude(command, tool, free)).toBe(`${more}run without the sandbox`);
    }
  });

  it.effect("says in the chat what it wants more, and our own panel gets only the command", () =>
    Effect.gen(function* () {
      const input = { dangerouslyDisableSandbox: true, sandbox: "none" };
      const inChat = withMoreOfClaude(command, "Bash", { command, ...input });
      expect(inChat).toBe(
        `${command}\n\nIf you allow this, the agent may also:\n- run without the sandbox\n- do something more that Combraton cannot name.`,
      );
      const requestId = yield* asks(input);
      expect(mayAlsoOf(requestId)).toHaveLength(2);
      expect(promptOf(requestId, inChat)).toBe(command);
      expect(withMoreOfClaude(command, "Bash", { command })).toBe(command);
      expect(withMoreOfClaude("Read a", "Read", { file_path: "a" })).toBe("Read a");
    }),
  );
});

describe("the hook", () => {
  it("decides nothing", async () => {
    expect(await hook("tool", folder)).toEqual({ continue: true });
  });

  it.effect("forgets a folder when many came after it", () =>
    Effect.gen(function* () {
      for (const id of ["first", ...Array.from({ length: 500 }, (_, index) => `later-${index}`)]) {
        yield* Effect.promise(() => hook(id, folder));
      }
      expect(wholeCommandOf(yield* keep("first"), command)).toBeUndefined();
    }),
  );
});
