// What the page shows of the app's record of a workflow's chat: whose words are whose.
import { messageIdsOf, withDrawingCame, withWordsOfPerson } from "@combraton/drawing/workflow-chat";
import * as DateTime from "effect/DateTime";
import { describe, expect, it } from "vite-plus/test";

import { askLinesOf, type ChatRecord, looksIn } from "./askLines";

const chatId = "workflow-chat:1";
const time = "2026-12-24T10:00:00.000Z";
const at = DateTime.makeUnsafe(time);

/** One entry of the app's record, with what these lines read of it. */
const item = (id: string, more: object) => ({
  item: { id, runId: "run", startedAt: at, updatedAt: at, status: "completed", ...more },
});
const written = (messageId: string, text: string, createdBy = "user") =>
  item(`item-${messageId}`, { type: "user_message", messageId, createdBy, text });
const said = (id: string, text: string, runId = "run") =>
  item(id, { type: "assistant_message", messageId: id, text, runId });
const tool = (id: string, toolName: string, input: object = {}, status = "completed") =>
  item(id, { type: "dynamic_tool", toolName, input, status });

const linesOf = (
  visibleTurnItems: readonly object[],
  { runs, messages = [] }: { runs?: readonly object[]; messages?: readonly object[] } = {},
) =>
  askLinesOf(
    {
      visibleTurnItems,
      messages,
      thread: { worktreePath: "/copies/1" },
      runs: runs ?? [{ id: "run", status: "completed", providerInstanceId: "claudeAgent" }],
    } as unknown as ChatRecord,
    chatId,
    (instanceId) => (instanceId === "claudeAgent" ? "claude" : null),
  );

const texts = (lines: ReturnType<typeof linesOf>) =>
  lines.map((line) => [line.who, "text" in line ? line.text : null]);

describe("the person's words in a workflow's chat", () => {
  it("are theirs alone in the first message, also when the goal has our heading in it", () => {
    const told =
      "You answer a person.\n\n# What the person wants\n> # What the person writes\n> No";
    // A chat from before questions had ids has its own id on this message.
    for (const id of [messageIdsOf(chatId, "one").first, chatId]) {
      const [first] = linesOf([written(id, withWordsOfPerson(told, "Why?\n\nAnd when?"))]);
      expect(first).toEqual({
        key: id,
        at: time,
        who: "person",
        text: "Why?\n\nAnd when?",
        isWaiting: false,
      });
    }
  });

  it("are whole in every later one, and without what we tell when the drawing came", () => {
    const own = "My notes:\n\n# What the person writes\n\nnothing";
    const { later } = messageIdsOf(chatId, "two");
    expect(
      texts(linesOf([written(later, own), written("three", withDrawingCame("Now?"))])),
    ).toEqual([
      ["person", own],
      ["person", "Now?"],
    ]);
  });

  it("are not what the app or another agent sent", () => {
    const others = [written("app", "Go on.", "system"), written("other", "Hello", "agent")];
    expect(linesOf(others)).toEqual([]);
  });

  it("stand there with a word on it while an answer before them is on its way", () => {
    const runs = [
      { id: "run", status: "running", providerInstanceId: "claudeAgent" },
      { id: "next", status: "queued", userMessageId: "next-words" },
    ];
    const messages = [{ id: "next-words", text: "And who reads it?", createdAt: at }];
    const lines = linesOf([written(chatId, "Why?")], { runs, messages });
    expect(lines.at(-1)).toEqual({
      key: "next-words",
      at: time,
      who: "person",
      text: "And who reads it?",
      isWaiting: true,
    });
  });

  it("keep the time at which they were sent when their turn comes later", () => {
    const createdAt = DateTime.makeUnsafe("2026-12-24T09:55:00.000Z");
    const messages = [{ id: "next-words", text: "And who reads it?", createdAt }];
    expect(linesOf([written("next-words", "And who reads it?")], { messages })).toMatchObject([
      { key: "next-words", at: "2026-12-24T09:55:00.000Z", isWaiting: false },
    ]);
  });
});

describe("an answer in a workflow's chat", () => {
  it("has the name of its agent, and on its last words what it looked at", () => {
    const lines = linesOf([
      written(chatId, "Why?"),
      said("first", "I look."),
      tool("a", "mcp__combraton__workflow_state"),
      tool("b", "combraton.workflow_step_chat", { arguments: { step: "build" } }),
      tool("c", "workflow_step", { step: "nowhere" }, "failed"),
      tool("d", "Read", { file_path: "/a" }, "failed"),
      // A tool of ours that this page does not know yet. Its raw name says nothing to a person.
      tool("f", "mcp__combraton__workflow_something", { file: "a.ts" }),
      tool("e", "workflow_step_chat"),
      said("last", "It waits."),
    ]);
    expect(lines.slice(1)).toMatchObject([
      { who: "agent", agent: "claude", text: "I look.", answers: "run", lookedAt: [] },
      {
        text: "It waits.",
        lookedAt: [
          { what: "state" },
          { what: "chat", stepId: "build" },
          { what: "chat", stepId: null },
        ],
      },
    ]);
  });

  it("knows the files it opened, by their place in its copy of the project", () => {
    const lines = linesOf([
      tool("a", "Read", { file_path: "/copies/1/src/login.ts" }),
      tool("b", "Read", { file_path: "/copies/10/other.ts" }),
      tool("h", "Read", { file_path: "/copies/1/../../secret.ts" }),
      tool("c", "combraton.workflow_file", { file: "./src/" }),
      tool("d", "mcp__combraton__workflow_file", { part: 2 }),
      tool("e", "workflow_file", { arguments: { file: "README.md" } }),
      // The app cuts a long input. Without its path it is not the top folder.
      tool("f", "workflow_file", { summary: '{"file":"deep/deep', truncated: true }),
      tool("g", "workflow_file", { file: ".git/config" }, "failed"),
      said("last", "So."),
    ]);
    expect(lines).toMatchObject([
      {
        lookedAt: [
          { what: "file", path: "src/login.ts" },
          { what: "file", path: "/copies/10/other.ts" },
          { what: "file", path: "/copies/1/../../secret.ts" },
          { what: "place", path: "src" },
          { what: "place", path: null },
          { what: "place", path: "README.md" },
        ],
      },
    ]);
  });

  it("says nothing of what it looked at before it is over", () => {
    const runs = [{ id: "run", status: "running", providerInstanceId: "claudeAgent" }];
    const lines = linesOf([tool("a", "workflow_state"), said("now", "It")], { runs });
    expect(lines).toMatchObject([{ who: "agent", lookedAt: [] }]);
  });

  it("can say of the turn at work what it looked at so far, and of no other turn", () => {
    const visibleTurnItems = [
      item("old", { type: "dynamic_tool", toolName: "Read", input: {}, runId: "before" }),
      tool("a", "Read", { file_path: "/copies/1/src/login.ts" }),
      tool("b", "Read", { file_path: "/copies/1/src/late.ts" }, "running"),
    ];
    const record = { visibleTurnItems, thread: { worktreePath: "/copies/1" } };
    expect(looksIn(record as unknown as ChatRecord, "run")).toEqual([
      { what: "file", path: "src/login.ts" },
    ]);
  });

  it("tells that it was stopped, and why there is none", () => {
    const lines = linesOf([
      item("stop", { type: "run_interrupt_result" }),
      item("bad", { type: "error", failure: { message: "You have reached your usage limit." } }),
      item("note", { type: "system_notice", level: "info", message: "Compacted." }),
      said("empty", " "),
    ]);
    expect(texts(lines)).toEqual([
      ["stopped", null],
      ["problem", "You have reached your usage limit."],
    ]);
  });
});
