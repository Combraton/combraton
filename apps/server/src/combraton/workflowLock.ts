// What the agent in the chat about a workflow may do on this computer: read the copy it was given.
import type * as ProviderAdapter from "@combraton-base/provider-core/server/ProviderAdapter";
import * as Effect from "effect/Effect";

// Claude Code gets no tool that writes, Codex works in the sandbox of the operating system, and what the
// program of Gemini asks for is refused. MiniMax works in the program of Claude Code. What the other
// programs do with these settings, nobody has checked.
const programs: ReadonlySet<string> = new Set(["claudeAgent", "codex", "antigravity"]);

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
      "Only Claude Code, Codex, Gemini and MiniMax answer questions about a workflow.",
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
