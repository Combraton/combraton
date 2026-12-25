// Searching the chat of a step, in the app's own timeline, with lines that the test makes up.
import "../index.css";

import {
  EnvironmentId,
  MessageId,
  type OrchestrationV2TurnItem,
  ThreadId,
  TurnItemId,
} from "@combraton-base/contracts";
import { scopeThreadRef } from "@combraton-base/client-runtime/environment";
import { ChatTools } from "@combraton/web";
import { rows } from "@combraton/web/examples/works.ts";
import { RegistryProvider, useAtomMount } from "@effect/atom-react";
import * as DateTime from "effect/DateTime";
import type { Atom } from "effect/reactivity";
import { type ComponentProps, type ReactNode, useState } from "react";
import { describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { render, type Screen } from "../../test/render";
import { makeThreadProjectionFixture } from "../test-fixtures";
import { environmentThreadDetails } from "../state/threads";
import { callsFor } from "./calls";
import { StepChat } from "./StepChat";

type Line = OrchestrationV2TurnItem;
type Command = Extract<Line, { type: "command_execution" }>;

const environmentId = EnvironmentId.make("here");
const threadId = ThreadId.make("chat");

const at = DateTime.makeUnsafe("2026-12-24T10:00:00.000Z");
const base = (id: string) => ({
  id: TurnItemId.make(id),
  threadId,
  runId: null,
  nodeId: null,
  providerThreadId: null,
  providerTurnId: null,
  nativeItemRef: null,
  parentItemId: null,
  ordinal: 0,
  status: "completed" as const,
  title: null,
  startedAt: at,
  completedAt: at,
  updatedAt: at,
});
const said = (id: string, text: string): Line => ({
  ...base(id),
  type: "assistant_message",
  messageId: MessageId.make(`message ${id}`),
  text,
  streaming: false,
});
const command = (id: string, input: string, more: Partial<Command> = {}): Line => ({
  ...base(id),
  type: "command_execution",
  input,
  output: "",
  exitCode: 0,
  ...more,
});

const lines = [
  said("plan", "I will add a queue with one row per parcel."),
  command("list", "ls src/notify", { output: "queue.ts\nsend.ts" }),
  command("test", "npm test", { output: "38 passed\nexpiry sends twice", exitCode: 1 }),
  said("end", "The parcel gets one message now."),
];

const thought: Line = { ...base("thought"), type: "reasoning", text: "First…", streaming: false };
const tool: Line = { ...base("tool"), type: "dynamic_tool", toolName: "Read", input: {} };
const edit: Line = { ...base("edit"), type: "file_change", fileName: "src/queue.ts" };
const running = { status: "running", output: undefined, exitCode: undefined } as const;
const gapWords = {
  waits: 'Looking for "needle". Still reading 1 line.',
  runs: 'Nothing found for "needle". What still runs was not searched.',
  edits: 'Nothing found for "needle". The text of edits was not searched.',
};

type Filter = Pick<ComponentProps<typeof ChatTools>, "show" | "query">;

// Keeps what the server said while the code of the timeline is still on its way.
function Keep({ atom, children }: { readonly atom: Atom.Atom<unknown>; children?: ReactNode }) {
  useAtomMount(atom);
  return children;
}

function Chat() {
  const [filter, setFilter] = useState<Filter>({ show: "everything", query: "" });
  return (
    <div className="flex h-[700px] w-[560px] flex-col bg-card text-foreground">
      <ChatTools
        {...filter}
        onShow={(show) => setFilter({ ...filter, show })}
        onQuery={(query) => setFilter({ ...filter, query })}
      />
      <StepChat environmentId={environmentId} chatId={threadId} {...filter} readOnly />
    </div>
  );
}

/** The chat with these lines, as the app has them from its server, and whether there are more. */
function show(items: readonly Line[], more = false) {
  const threadRef = scopeThreadRef(environmentId, threadId);
  const visibleTurnItems = items.map((item, position) => ({
    position,
    visibility: "local" as const,
    sourceThreadId: threadId,
    sourceItemId: item.id,
    item,
  }));
  const projection = { ...makeThreadProjectionFixture(), visibleTurnItems };
  const thread = environmentThreadDetails.threadAtom(threadRef);
  const history = environmentThreadDetails.historyAtom(threadRef);
  const known = [
    [thread, { projection }],
    [history, { hasMoreHistory: more, loading: false, error: null }],
  ] as const;
  return render(
    <RegistryProvider initialValues={known}>
      <Keep atom={thread}>
        <Keep atom={history}>
          <Chat />
        </Keep>
      </Keep>
    </RegistryProvider>,
  );
}

const search = (screen: Screen, words: string) =>
  userEvent.fill(screen.getByRole("searchbox", { name: "Search this chat" }), words);
const says = (screen: Screen, words: string) =>
  expect.element(screen.getByRole("status")).toHaveTextContent(words);
const marks = () => [...(CSS.highlights.get("combraton-chat-search") ?? [])] as Range[];
const marked = () => marks().map((range) => range.toString());
/** Whether a person sees the end of what is marked, and nothing cuts it off. */
const isInView = (range: Range) => {
  const { right, top, height } = range.getBoundingClientRect();
  const seen = document.elementFromPoint(right - 2, top + height / 2);
  return seen !== null && seen.contains(range.endContainer);
};

const told = (id: string, text: string, createdBy: "system" | "user" = "system"): Line => ({
  ...base(id),
  type: "user_message",
  createdBy,
  creationSource: createdBy === "user" ? "web" : "server",
  messageId: MessageId.make(`message ${id}`),
  inputIntent: "turn_start",
  text,
  attachments: [],
});

it("says where a later round begins, and never above what the person wrote", async () => {
  const words = "You do one step of a larger piece of work.\n\nYour work was sent back.";
  const why = "The expiry message still sends.";
  const reasons = [{ by: "review", name: "Review the change", why }];
  const begins = { messageId: "message two", round: 2, reasons };
  const ofWork = rows.slice(0, 1).map((row) => ({ ...row, heldChatIds: [threadId] }));
  Object.assign(callsFor(environmentId), {
    watchAllWork: (_input: object, onUpdate: (update: object) => void) => {
      onUpdate({ type: "whole", rows: ofWork });
      return () => undefined;
    },
    chatRounds: ({ chatId }: { readonly chatId: string }) =>
      Promise.resolve({ rounds: chatId === threadId ? [begins] : [] }),
  });
  const pasted = told("pasted", words, "user");
  await using screen = await show([told("one", words), pasted, ...lines, told("two", words)]);
  await expect.element(screen.getByText(`Round 2, sent back by the review: ${why}`)).toBeVisible();
  expect(screen.getByText(/sent back by/).elements()).toHaveLength(1);
});

describe("searching the chat of a step", () => {
  it("shows the lines with the words, marks them, and says how many there are", async () => {
    await using screen = await show(lines);
    await expect.element(screen.getByText("The parcel gets one message now.")).toBeVisible();
    await search(screen, "PARCEL");
    await says(screen, '2 lines with "PARCEL".');
    await expect.poll(marked).toEqual(["parcel", "parcel"]);
    await expect.element(screen.getByText("npm test")).not.toBeInTheDocument();
    await search(screen, "");
    await expect.element(screen.getByRole("status")).not.toBeInTheDocument();
    expect(marked()).toEqual([]);
  });

  it("finds what a command printed, and opens the line in which it is folded away", async () => {
    await using screen = await show(lines);
    await search(screen, "sends twice");
    await says(screen, '1 line with "sends twice".');
    await expect.poll(marked).toEqual(["sends twice"]);
    await expect.element(screen.getByText(/expiry sends twice/)).toBeVisible();
  });

  it.each([
    ["an output", command("long", "npm run build", { outputOmitted: true }), "waits"],
    ["a thought", { ...thought, textOmitted: true }, "waits"],
    ["the answer of a tool", { ...tool, outputOmitted: true }, "waits"],
    ["what still runs", command("runs", "npm start", { ...running, outputOmitted: true }), "runs"],
    ["the text of an edit", edit, "edits"],
  ] satisfies readonly (readonly [string, Line, keyof typeof gapWords])[])(
    "does not say that nothing was found alone when it did not see %s",
    async (_what, held, gap) => {
      await using screen = await show([held]);
      await search(screen, "needle");
      await says(screen, gapWords[gap]);
    },
  );

  it.each([
    [
      "under Show more",
      Array.from({ length: 12 }, (_, at) => `echo ${at}${at === 9 ? " needle" : ""}`),
    ],
    ["at the cut end of a label", [`echo ${"a long word ".repeat(20)} needle`]],
  ])("brings a word into view that stands %s of a command", async (_where, input) => {
    await using screen = await show([command("long", input.join("\n"), { output: "ok" })]);
    await search(screen, "needle");
    await says(screen, '1 line with "needle".');
    await expect.poll(() => marks().some(isInView)).toBe(true);
  });

  it("searches only in the lines that are chosen", async () => {
    await using screen = await show(lines);
    await search(screen, "queue");
    await says(screen, '2 lines with "queue".');
    await screen.getByRole("button", { name: "Messages only" }).click();
    await says(screen, '1 line with "queue" among the messages.');
    await screen.getByRole("button", { name: "Problems" }).click();
    await says(screen, 'Nothing found for "queue" among the problems.');
  });

  it("offers the rest of a chat that is loaded in part, also when nothing was found", async () => {
    await using screen = await show(lines, true);
    await search(screen, "nowhere");
    await says(screen, 'Nothing found for "nowhere" in the part that is loaded.');
    await expect.element(screen.getByRole("button", { name: /earlier/i })).toBeVisible();
  });
});
