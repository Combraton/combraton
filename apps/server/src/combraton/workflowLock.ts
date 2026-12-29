// What the agent in the chat about a workflow may do on this computer: read the copy it was given.
import type * as ProviderAdapter from "@combraton-base/provider-core/server/ProviderAdapter";
import * as Effect from "effect/Effect";

// Claude Code gets no tool that writes, Codex none that touches a file or runs a command. MiniMax works
// in the program of Claude Code. Gemini has no such wall: its own servers and hooks start with it.
// What the other programs do with these settings, nobody has checked.
const programs: ReadonlySet<string> = new Set(["claudeAgent", "codex"]);

/**
 * How such an agent works, whatever mode the chat is in. It fails with a sentence when that cannot be
 * promised: for another program, and for a chat that was moved out of its copy into the project.
 */
export const readingPolicy = Effect.fnUntraced(function* (
  copy: string | null,
  program: string | undefined,
): Effect.fn.Return<ProviderAdapter.ProviderAdapterRuntimePolicy, string> {
  if (program === undefined || !programs.has(program)) {
    return yield* Effect.fail(
      "Only Claude Code, Codex and MiniMax answer questions about a workflow. Choose one of them.",
    );
  }
  if (copy === null) return yield* Effect.fail("This chat has no copy of the project to read.");
  return {
    runtimeMode: "approval-required",
    maxRuntimeMode: "approval-required",
    interactionMode: "default",
    cwd: copy,
    // Together: it only reads, and what it asks for is refused instead of shown to the person.
    approvalPolicy: "never",
    sandboxPolicy: { type: "readOnly" },
  };
});

/**
 * What stays of the settings among the launch arguments of Claude Code: only `env`, where MiniMax has
 * its address and its key. No hook runs. The app's own ones only matter to tools that are not there.
 */
export const claudeOnlyAnswers = <Env>(env: Env | undefined) => ({
  ...(env === undefined ? {} : { env }),
  disableAllHooks: true,
});

// A command that a saved rule of the person allows runs outside the sandbox, so no command runs at all.
// The others start something beside the chat: agents, programs, servers, pictures, or notes of their own.
const offInCodex = [
  "shell_tool",
  "unified_exec",
  "shell_snapshot",
  "apps",
  "plugins",
  "hooks",
  "multi_agent",
  "multi_agent_v2",
  "agent_message_board",
  "memories",
  "goals",
  "image_generation",
  "view_image",
  "request_permissions_tool",
  "skill_mcp_dependency_install",
  "tool_suggest",
];

/** The settings with which Codex has no tool of its own that could write, start or fetch something. */
export const codexOnlyAnswers = {
  web_search: "disabled",
  notify: [],
  "agents.enabled": false,
  ...Object.fromEntries(offInCodex.map((name) => [`features.${name}`, false])),
};

/**
 * Fails with a sentence when Codex would start a server of the person in this chat: when it did not
 * tell their names, and for a name with a dot, which cannot be switched off for one chat.
 */
export const codexServersGoOff = (
  names: { readonly withDot: ReadonlyArray<string> } | undefined,
) => {
  if (names === undefined) {
    return Effect.fail(
      "Codex could not read its settings, so nobody knows which servers it would start here. Mend them, or choose another agent.",
    );
  }
  const [name] = names.withDot;
  if (name === undefined) return Effect.void;
  return Effect.fail(
    `Codex cannot switch off your server "${name}" for this chat, because its name has a dot. Rename it, or choose another agent.`,
  );
};
