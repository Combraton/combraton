import { ThreadId } from "@combraton-base/contracts";
import type { LogProps } from "@combraton/web";
import { describe, expect, it } from "vite-plus/test";

import { chat, item, loaded, ownLine, runs, says, searches, told } from "./fixtures/logExamples";
import { createLogRows, type LoadedChat, type LogRow } from "./logRows";

const none = new Map<string, never>();
const rowsOf = (
  chats: readonly LoadedChat[],
  lines: LogProps["lines"] = [],
  filter: Partial<Pick<LogProps, "show" | "query">> = {},
) =>
  createLogRows()({
    chats,
    lines,
    own: "there",
    show: "everything",
    query: "",
    read: none,
    ...filter,
  }).rows;

const textOf = (row: LogRow): string => {
  if (row.kind === "own") return row.line.key;
  if (row.kind === "day") return row.kind;
  if (row.kind !== "chat") return `${row.kind} ${row.chat.stepId}`;
  const [first] = row.rows;
  if (first?.kind === "message") return `${row.chat.stepId}: ${first.message.text}`;
  return `${row.chat.stepId}: ${first?.kind} of ${row.items.length}`;
};
const texts = (...given: Parameters<typeof rowsOf>) => rowsOf(...given).map(textOf);

describe("the lines of all steps", () => {
  it("stand in the order of time, whichever chat or check they come from", () => {
    const build = loaded(chat("build"), [
      says("chat-build", 10, "I begin"),
      says("chat-build", 40, "I am done"),
    ]);
    const plan = loaded(chat("plan", 15), [says("chat-plan", 20, "The plan")]);
    expect(texts([build, plan], [ownLine("check", 30)])).toEqual([
      "build: I begin",
      "plan: The plan",
      "check",
      "build: I am done",
    ]);
  });

  it("leave out what the app told an agent, and keep what the person told it", () => {
    const items = [
      told("chat-a", 1, "The brief", "app"),
      told("chat-a", 9, "Use 6 hours", "person"),
    ];
    expect(texts([loaded(chat("a"), items)])).toEqual(["a: Use 6 hours"]);
  });

  it("leave out what stood in the chat before its step began in this run", () => {
    const items = [says("chat-a", 1, "Before"), says("chat-a", 101, "Now")];
    expect(texts([loaded(chat("a", 100), items)])).toEqual(["a: Now"]);
    const copied = { ...says("chat-a", 101, "Copied"), visibility: "inherited" as const };
    expect(texts([loaded(chat("a", 100), [copied])])).toEqual([]);
  });

  it("put three small actions in a row together, and never a command", () => {
    const small = [1, 2, 3].map((at) => searches("chat-a", at));
    expect(texts([loaded(chat("a"), [...small, runs("chat-a", 9, "npm test")])])).toEqual([
      "a: work-toggle of 3",
      "a: work of 1",
    ]);
    expect(texts([loaded(chat("a"), small.slice(1))])).toHaveLength(2);
    // Whoever searches wants to see each line that was found.
    expect(texts([loaded(chat("a"), small)], [], { query: "word" })).toHaveLength(3);
  });

  it("leave what runs this moment to the end of the log", () => {
    const sleep = { type: "command_execution", input: "sleep" } as const;
    const now = item("chat-a", 5, { ...sleep, status: "running" });
    expect(texts([loaded({ ...chat("a"), isWorking: true }, [now])])).toEqual([]);
    // Nobody ended it, but its step is over. It is not left out without a word.
    expect(texts([loaded(chat("a"), [now])])).toEqual(["a: work of 1"]);
    const cutOff = item("chat-a", 5, { ...sleep, status: "interrupted" });
    expect(texts([loaded(chat("a"), [cutOff])])).toHaveLength(1);
  });
});

describe("what a step handed in", () => {
  const handed = { ...ownLine("handed", 90, "said"), silentChat: "chat-a" };
  const brief = told("chat-a", 1, "The brief", "app");
  const submit = item("chat-a", 80, {
    type: "dynamic_tool",
    toolName: "mcp__combraton__combraton_submit_output",
    status: "completed",
  });

  it("stands in the log when its chat shows nothing else", () => {
    const silent = loaded(chat("a"), [brief, submit]);
    expect(texts([silent], [handed])).toEqual(["handed"]);
    expect(texts([silent], [handed], { show: "messages" })).toEqual(["handed"]);
    expect(texts([silent], [handed], { show: "problems" })).toEqual([]);
    expect(texts([silent], [handed], { query: "HAND" })).toEqual(["handed"]);
  });

  it("does not stand there beside what the agent said or did", () => {
    const said = loaded(chat("a"), [brief, says("chat-a", 9, "I read it."), submit]);
    expect(texts([said], [handed])).toEqual(["a: I read it."]);
    const did = loaded(chat("a"), [runs("chat-a", 9, "npm test"), submit]);
    // The filter hides what it did, but its log is not silent.
    expect(texts([did], [handed], { show: "messages" })).toEqual([]);
    expect(texts([did], [handed], { query: "handed" })).toEqual([]);
  });

  it("does not stand there while nobody knows whether the chat shows more", () => {
    const closed = loaded(chat("a"), [], { state: "closed" });
    expect(texts([closed], [handed])).toEqual(["closed a"]);
    const threadId = ThreadId.make("chat-a");
    const older = loaded(chat("a"), [submit], { earlier: { threadId } });
    expect(texts([older], [handed])).toEqual(["held a"]);
    expect(texts([], [handed])).toEqual([]);
  });
});

describe("the words of a line", () => {
  const labels = (...items: Parameters<typeof loaded>[1]) =>
    rowsOf([loaded(chat("a"), items)]).map((row) =>
      row.kind === "chat" && row.rows[0]?.kind === "work" ? row.rows[0].displayLabel : null,
    );
  const command = { type: "command_execution", input: "bash -lc 'npm test'" } as const;

  it("say of an agent's command that it ran, as those of a check do, and which one", () => {
    const described = item("chat-a", 1, { ...command, description: "Run the tests" });
    expect(labels(described, runs("chat-a", 5, "npm run lint", 1))).toEqual([
      "Ran npm test",
      "Ran npm run lint",
    ]);
  });

  it("never say it of a command that nobody ran", () => {
    const refused = { ...command, status: "failed", toolNonExecutionKind: "declined" } as const;
    expect(labels(item("chat-a", 1, refused))[0] ?? "").not.toContain("Ran");
  });

  it("leave out that the result was handed in, unless that failed", () => {
    // Claude Code and Codex each write the name of a tool in their own way.
    for (const toolName of [
      "mcp__combraton__combraton_submit_output",
      "combraton.combraton_submit_output",
    ]) {
      const submit = { type: "dynamic_tool", toolName, input: {} } as const;
      expect(labels(item("chat-a", 1, submit))).toEqual([]);
      expect(labels(item("chat-a", 1, { ...submit, status: "failed" }))).toHaveLength(1);
    }
  });
});

describe("a new day", () => {
  it("stands as one line between the last line of a day and the first of the next", () => {
    const day = 24 * 3600;
    const lines = [ownLine("one", 5), ownLine("two", 9), ownLine("three", day + 1)];
    expect(texts([], lines)).toEqual(["one", "two", "day", "three"]);
    expect(texts([], lines.slice(0, 2))).toEqual(["one", "two"]);
  });
});

describe("a filter", () => {
  const items = [
    says("chat-a", 1, "The queue"),
    runs("chat-a", 2, "npm test", 1),
    runs("chat-a", 3, "npm run lint"),
  ];
  const lines = [ownLine("queue check", 5, "wrong"), ownLine("answer", 6, "said")];

  it("shows only problems, or only what was said", () => {
    const chats = [loaded(chat("a"), items)];
    expect(texts(chats, lines, { show: "problems" })).toEqual(["a: work of 1", "queue check"]);
    expect(texts(chats, lines, { show: "messages" })).toEqual(["a: The queue", "answer"]);
  });

  it("searches the lines of every chat and of the run", () => {
    const chats = [loaded(chat("a"), items)];
    expect(texts(chats, lines, { query: "QUEUE" })).toEqual(["a: The queue", "queue check"]);
  });

  it("does not show what is not loaded as if it had been found", () => {
    const closed = loaded(chat("b", 3), [], { state: "closed" });
    expect(texts([closed], lines, { query: "answer" })).toEqual(["answer"]);
  });
});

describe("what is known", () => {
  const known = (own: LogProps["own"], state: LoadedChat["state"]) => {
    const chats = [loaded(chat("a"), [], { state })];
    const asked = { show: "problems", query: "", read: none } as const;
    const { whole, state: all } = createLogRows()({ chats, lines: [], own, ...asked });
    return [all, whole];
  };

  it("is all only when the run and every chat are there", () => {
    expect(known("there", "there")).toEqual(["there", true]);
    expect(known("loading", "there")).toEqual(["loading", false]);
    expect(known("there", "loading")).toEqual(["loading", false]);
    expect(known("there", "closed")).toEqual(["loading", false]);
    expect(known("failed", "loading")).toEqual(["failed", false]);
    expect(known("there", "failed")).toEqual(["failed", false]);
    expect(known("there", "deleted")).toEqual(["there", false]);
  });
});

describe("what is not loaded", () => {
  it("is said at the time when the step began", () => {
    const chats = [
      loaded(chat("a"), [says("chat-a", 1, "One")]),
      loaded(chat("b", 5), [], { state: "closed" }),
    ];
    expect(texts(chats, [ownLine("check", 9)])).toEqual(["a: One", "closed b", "check"]);
  });

  it("is offered where a long turn holds its lines back, with their number", () => {
    const anchor = runs("chat-a", 5, "git status");
    const deferredWork = { cursor: "c", itemCount: 198, lastOrdinal: 200 };
    const held = { ...anchor, item: { ...anchor.item, deferredWork } };
    const rows = rowsOf([loaded(chat("a"), [says("chat-a", 1, "One"), held])]);
    expect(rows.map(textOf)).toEqual(["a: One", "a: work of 1", "held a"]);
    expect(rows[2]).toMatchObject({
      // The line that stands for them is one of the 198, and it is there.
      count: 197,
      // One page of them, and not all.
      ask: { threadId: ThreadId.make("chat-a"), workAnchorId: anchor.sourceItemId, detach: true },
    });
    // The server sends the newest of them first, so they come below what is still missing.
    const page = [held, says("chat-a", 150, "Newest"), says("chat-a", 201, "End")];
    expect(texts([loaded(chat("a"), page)])).toEqual([
      "a: work of 1",
      "held a",
      "a: Newest",
      "a: End",
    ]);
  });

  it("is offered before the first line when older turns are missing, but not of another run", () => {
    const threadId = ThreadId.make("chat-a");
    const earlier = { threadId };
    const items = [says("chat-a", 50, "Later")];
    const rows = rowsOf([loaded(chat("a", 10), items, { earlier })]);
    expect(rows.map(textOf)).toEqual(["held a", "a: Later"]);
    expect(rows[0]).toMatchObject({ count: null, ask: earlier });
    const old = [says("chat-a", 1, "Before"), ...items];
    expect(texts([loaded(chat("a", 10), old, { earlier })])).toEqual(["a: Later"]);
  });
});
