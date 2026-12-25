import type { MemoryRow, MemoryUse, WorkRow } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";

import { filters, found, placeName, usesByPlace, usesLine } from "./memory-words.ts";

const use = (change: Partial<MemoryUse>): MemoryUse => ({
  how: "given",
  by: "codex",
  workId: "work-1",
  stepId: "build",
  chatId: "chat-1",
  at: "2026-12-24T10:00:00.000Z",
  ...change,
});
const note = (change: Partial<MemoryRow>): MemoryRow => ({
  memoryId: "a",
  kind: "decision",
  text: "Round tax down.",
  by: "claude",
  confirmed: true,
  maybeOutdated: false,
  changedFiles: [],
  files: ["src/tax.ts"],
  savedAt: "2026-12-24T10:00:00.000Z",
  source: { workId: null, runId: null, stepId: null, chatId: null },
  uses: [],
  ...change,
});
const work: WorkRow = {
  workId: "work-1",
  projectId: "shop",
  title: "Pickup messages",
  state: "done",
  stepsDone: 1,
  steps: 1,
  requests: 0,
  requestIds: [],
  pausedRunIds: [],
  heldChatIds: [],
  now: "",
  updatedAt: "2026-12-24T10:00:00.000Z",
  archived: false,
  startedFromChat: null,
  chats: [
    { stepId: "build", name: "Build the queue", chatId: "chat-1", state: "done", endedAt: null },
  ],
};

describe("a search in the memory", () => {
  const all = [note({}), note({ memoryId: "b", text: "Use Postgres.", by: "person", files: [] })];
  const ids = (search: string) => found(all, search).map(({ memoryId }) => memoryId);

  it("looks at the text, the files and the author, and wants every word", () => {
    expect(ids("")).toEqual(["a", "b"]);
    expect(ids("ROUND tax.ts")).toEqual(["a"]);
    expect(ids("claude")).toEqual(["a"]);
    expect(ids("round postgres")).toEqual([]);
  });

  it("has a group for what nobody confirmed and for what may be out of date", () => {
    expect(filters.unconfirmed.has(note({ confirmed: false }))).toBe(true);
    // The person said it themselves, so nothing waits for them.
    const quote = "Never round the tax up.";
    expect(filters.unconfirmed.has(note({ confirmed: false, quote }))).toBe(false);
    expect(found([note({ quote })], "never up")).toHaveLength(1);
    expect(filters.outdated.has(note({}))).toBe(false);
  });
});

describe("the use of a note", () => {
  it("is counted by what happened", () => {
    expect(usesLine([])).toBe("No agent has used it yet");
    expect(usesLine([use({}), use({}), use({}), use({ how: "actedOn" })])).toBe(
      "Given to an agent 3 times, acted on once",
    );
    expect(usesLine([use({ how: "lookedUp" }), use({ how: "lookedUp" })])).toBe("Looked up twice");
  });

  it("has one line for each agent and place, the newest first", () => {
    const lines = usesByPlace([
      use({}),
      use({ at: "2026-12-24T11:00:00.000Z" }),
      use({ by: "claude", how: "lookedUp", at: "2026-12-24T12:00:00.000Z" }),
    ]);
    expect(lines.map(({ says }) => says)).toEqual([
      "Claude Code looked it up",
      "Codex was given it twice",
    ]);
  });
});

describe("the place of a note", () => {
  const at = (change: Partial<MemoryUse>) => placeName(use(change), [work]);

  it("is a step, a drawing, a chat or nothing", () => {
    expect(at({})).toBe("the step “Build the queue” of “Pickup messages”");
    expect(at({ stepId: "gone" })).toBe("“Pickup messages”");
    expect(at({ workId: null, stepId: "drawing", chatId: null })).toBe("a drawing");
    expect(at({ workId: "other" })).toBe("earlier work");
    expect(at({ workId: null, stepId: null })).toBe("a chat");
    expect(at({ workId: null, stepId: null, chatId: null })).toBeNull();
  });
});
