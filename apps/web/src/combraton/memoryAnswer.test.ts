// What a line in a chat says about a look into the memory of the project.
import { deriveTimelineEntriesFromVisibleTurnItems } from "../session-logic";
import { resolveWorkEntryToolPresentation } from "@combraton-base/client-runtime/work-log/presentation";
import { describe, expect, it } from "vite-plus/test";

import { asked } from "./runLog/fixtures/logExamples";
import { answerOfMemory } from "./memoryAnswer";

const wordsOf = (line: ReturnType<typeof asked>) => {
  const [entry] = deriveTimelineEntriesFromVisibleTurnItems({
    visibleTurnItems: [line],
    optimisticMessages: [],
  });
  if (entry?.kind !== "work") throw new Error("There is no line.");
  return resolveWorkEntryToolPresentation(entry.entry)?.displayName;
};

describe("a look into the memory", () => {
  it("says what the agent asked", () => {
    expect(wordsOf(asked("chat", 1, "how are messages\nsent"))).toBe(
      "Looked up memory: how are messages sent",
    );
  });

  it("does not say so when it did not work, or is not over", () => {
    const failed = { output: { isError: true, content: [{ type: "text", text: "Go on." }] } };
    expect(wordsOf(asked("chat", 1, "how", failed))).toBe("Failed to look up memory");
    expect(wordsOf(asked("chat", 1, "how", { status: "running", output: undefined }))).toBe(
      "Looking up memory",
    );
  });
});

describe("the answer of the memory", () => {
  it("is read as text, whatever way the agent's app hands it on", () => {
    const text = JSON.stringify({ known: "1. Use Postgres.\n2. No Redis." });
    const known = "1. Use Postgres.\n2. No Redis.";
    const ways = [
      text,
      [{ type: "text", text }],
      { content: [{ type: "text", text }], structuredContent: { known } },
    ];
    for (const output of ways)
      expect(answerOfMemory(asked("chat", 1, "how", { output }).item)).toBe(known);
  });

  it("is left alone for any other tool, and for an answer that is no text", () => {
    const other = { toolName: "docs.read", output: { known: "a page" } };
    expect(answerOfMemory(asked("chat", 1, "how", other).item)).toBe(null);
    expect(answerOfMemory(asked("chat", 1, "how", { output: "not known" }).item)).toBe(null);
  });
});
