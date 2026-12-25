// What stands under the last answer of a normal chat, and that it never moves what is above it.
import { scopeThreadRef } from "@combraton-base/client-runtime/environment";
import type { EnvironmentThreadShell } from "@combraton-base/client-runtime/state/shell";
import {
  CheckpointRef,
  EnvironmentId,
  MessageId,
  ProviderInstanceId,
  RunId,
  type ServerProvider,
  ThreadId,
} from "@combraton-base/contracts";
import type { WorkRow } from "@combraton/drawing/views";
import type { Calls } from "@combraton/web";
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import { RegistryContext } from "@effect/atom-react";
import type { LegendListRef } from "@legendapp/list/react";
import { type ComponentProps, useRef, useState } from "react";
import { describe, expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import "../index.css";
import { render } from "../../test/render";
import { MessagesTimeline } from "../components/chat/MessagesTimeline";
import { environmentPresentations } from "../state/presentation";
import { environmentThreadDetails, environmentThreadShells } from "../state/threads";
import { makeThreadFixture } from "../test-fixtures";
import { callsFor } from "./calls";
import { ChatEnd } from "./ChatEnd";
import { aMoment } from "./liveExample";
import { registryWith } from "./sidebarExample";

const threadId = ThreadId.make("chat");
const runId = RunId.make("last");
const at = "2026-12-25T10:00:00.000Z";
const codex = {
  instanceId: ProviderInstanceId.make("codex"),
  driver: "codex",
  enabled: true,
  installed: true,
  status: "ready",
  auth: { status: "authenticated" },
  models: [],
} as unknown as ServerProvider;

const ended = (status: "completed" | "interrupted") => ({
  latestRun: { runId, status, requestedAt: at, startedAt: at, completedAt: at },
  runtime: { status, activeRunId: null },
});

const turn = (status: "ready" | "missing", paths: readonly string[]) => ({
  runId,
  checkpointTurnCount: 1,
  checkpointRef: CheckpointRef.make("ref"),
  status,
  files: paths.map((path) => ({ path, kind: "modified", additions: 1, deletions: 0 })),
  assistantMessageId: null,
  completedAt: at,
});

type Shell = Partial<EnvironmentThreadShell>;
interface Shown {
  readonly shell?: object;
  readonly turns?: readonly ReturnType<typeof turn>[];
  readonly rows?: readonly Partial<WorkRow>[];
  readonly calls?: Partial<Calls>;
}

// Each has a server of its own, because the work of a server is kept.
let servers = 0;
async function show({ shell = {}, turns = [], rows = [], calls = {} }: Shown = {}) {
  const here = EnvironmentId.make(`end-${(servers += 1)}`);
  const threadRef = scopeThreadRef(here, threadId);
  Object.assign(callsFor(here), callsOf("draft"), {
    watchAllWork: ((_input, onUpdate) => {
      onUpdate({ type: "whole", rows: rows as readonly WorkRow[] });
      return () => undefined;
    }) satisfies Calls["watchAllWork"],
    ...calls,
  });
  const thread = makeThreadFixture({
    environmentId: here,
    id: threadId,
    title: "Show the last try",
    ...(ended("completed") as Shell),
    ...shell,
  });
  const registry = registryWith((seed) => [
    seed(environmentThreadShells.threadShellAtom(threadRef), thread),
    seed(environmentThreadDetails.checkpointSummariesAtom(threadRef), turns),
    seed(environmentPresentations.providersByEnvironmentAtom, new Map([[here, [codex]]])),
  ]);
  return render(
    <RegistryContext value={registry}>
      <ChatEnd threadRef={threadRef} />
    </RegistryContext>,
  );
}

const itsRow = (change: Partial<WorkRow>): Partial<WorkRow> => ({
  workId: "work",
  state: "draft",
  archived: false,
  startedFromChat: threadId,
  updatedAt: at,
  heldChatIds: [],
  chats: [{ stepId: "chat", name: "The chat", chatId: threadId, state: "done", endedAt: null }],
  ...change,
});

describe("the card under a normal chat", () => {
  it.each([
    ["two files", [turn("ready", ["a.ts", "b.ts"])], "Done: the change is made in 2 files."],
    ["one file", [turn("ready", ["a.ts"])], "Done: the change is made in 1 file."],
    [
      "no file",
      [turn("ready", [])],
      "Done: the agent has answered. The last answer changed no file.",
    ],
    ["nobody knows what", [turn("missing", [])], "Done: the agent has answered."],
  ])("says that the last answer changed %s", async (_what, turns, says) => {
    await using screen = await show({ turns });
    const card = screen.getByRole("region", { name: "Done" });
    await expect.element(card.getByText(says)).toBeVisible();
    await expect.element(card.getByText("Nothing was proved, because no check ran.")).toBeVisible();
  });

  it("puts a review behind the chat", async () => {
    const createWork = vi.fn(() => Promise.resolve({ workId: "made" }));
    await using screen = await show({ calls: { createWork } });
    await screen.getByRole("button", { name: "Add a review" }).click();
    await expect
      .poll(() => createWork.mock.calls)
      .toMatchObject([
        [
          {
            goal: "",
            chatId: threadId,
            from: { workflow: { loops: [{ from: "review", backTo: "chat" }] } },
          },
        ],
      ]);
  });

  it("asks what should be different before it makes another way", async () => {
    const createWork = vi.fn(() => Promise.resolve({ workId: "made" }));
    await using screen = await show({ calls: { createWork } });
    await screen.getByRole("button", { name: "Try another way from here" }).click();
    const make = screen.getByRole("button", { name: "Make the drawing" });
    await expect.element(make).toBeDisabled();
    await userEvent.keyboard("Use one column.");
    // Closing it by mistake loses no words.
    await screen.getByRole("button", { name: "Cancel" }).click();
    await screen.getByRole("button", { name: "Try another way from here" }).click();
    await make.click();
    await expect
      .poll(() => JSON.stringify(createWork.mock.calls))
      .toContain("Use one column.\\n\\nAn earlier way is in the files already:");
  });

  it("leads to the drawing that was begun with the chat", async () => {
    await using screen = await show({ rows: [itsRow({})] });
    await expect.element(screen.getByRole("button", { name: "Open the drawing" })).toBeVisible();
    await expect.element(screen.getByText("Add a review")).not.toBeInTheDocument();
  });

  const later = "2026-12-25T10:20:00.000Z";
  const earlier = "2026-12-25T09:00:00.000Z";
  const nothing = "Nothing was proved, because no check ran.";
  it.each<[string, Partial<WorkRow>, string, boolean]>([
    ["draft was archived", { archived: true }, "Add a review", true],
    ["work goes on", { state: "running", updatedAt: later }, "Open the drawing", false],
    ["work is over", { state: "done", updatedAt: later }, "Add a review", false],
    [
      "work was over before its last answer",
      { state: "done", updatedAt: earlier },
      "Add a review",
      true,
    ],
  ])("can grow again, or leads on, when its %s", async (_what, row, button, saysNothing) => {
    await using screen = await show({ rows: [itsRow(row)] });
    await expect.element(screen.getByRole("button", { name: button })).toBeVisible();
    // Once work of this chat ran, a check may have looked at what the chat made.
    if (saysNothing) await expect.element(screen.getByText(nothing)).toBeVisible();
    else await expect.element(screen.getByText(nothing)).not.toBeInTheDocument();
  });

  it("offers nothing that cannot be done in a chat with a folder of its own", async () => {
    await using screen = await show({ shell: { worktreePath: "/elsewhere" } });
    await expect.element(screen.getByRole("region", { name: "Done" })).toBeVisible();
    await expect.element(screen.getByRole("button")).not.toBeInTheDocument();
  });

  const running = { runtime: { status: "running", activeRunId: runId } };
  const lineage = { rootThreadId: threadId, parentThreadId: threadId };
  it.each<[string, Shown]>([
    ["its agent works", { shell: running }],
    ["its agent was stopped", { shell: ended("interrupted") }],
    ["it is the chat of a step", { rows: [itsRow({ state: "running", startedFromChat: null })] }],
    [
      "it is the chat of a step in an earlier path",
      {
        rows: [
          itsRow({ state: "done", startedFromChat: null, chats: [], heldChatIds: [threadId] }),
        ],
      },
    ],
    [
      "it belongs to another agent",
      { shell: { lineage: { ...lineage, relationshipToParent: "subagent" } } },
    ],
  ])("is not there while %s", async (_what, shown) => {
    await using screen = await show(shown);
    await aMoment();
    await expect.element(screen.getByRole("region", { name: "Done" })).not.toBeInTheDocument();
  });
});

type Props = ComponentProps<typeof MessagesTimeline>;

const entries: Props["timelineEntries"] = Array.from({ length: 12 }, (_, index) => ({
  id: `entry-${index}`,
  kind: "message",
  createdAt: at,
  message: {
    id: MessageId.make(`message-${index}`),
    role: index % 2 === 0 ? "user" : "assistant",
    text: `Line ${index}. ${"The queue keeps what was not sent. ".repeat(12)}`,
    runId: null,
    createdAt: at,
    updatedAt: at,
    streaming: false,
  },
}));

function Timeline({ chatEnd }: Pick<Props, "chatEnd">) {
  const listRef = useRef<LegendListRef | null>(null);
  const [key] = useState(() => `end:${Math.random()}`);
  return (
    <div className="relative flex h-[500px] w-[700px] flex-col">
      <MessagesTimeline
        isWorking={false}
        listRef={listRef}
        latestRun={null}
        turnDiffSummaries={[]}
        runs={[]}
        routeThreadKey={key}
        onOpenThread={() => undefined}
        onForkFromRun={() => Promise.resolve()}
        supportsConversationRollback={false}
        onRevertToTurnCount={() => undefined}
        isRevertingCheckpoint={false}
        onImageExpand={() => undefined}
        activeThreadEnvironmentId={EnvironmentId.make("end")}
        markdownCwd={undefined}
        resolvedTheme="light"
        timestampFormat="locale"
        workspaceRoot={undefined}
        anchorMessageId={null}
        onAnchorReady={() => undefined}
        onAnchorSizeChanged={() => undefined}
        contentInsetEndAdjustment={80}
        emptyPlaceholderInset={0}
        liveFollowEnabled
        onIsAtEndChange={() => undefined}
        timelineEntries={entries}
        chatEnd={chatEnd}
      />
    </div>
  );
}

it("moves nothing when it comes under a chat that is read to its end, and when it goes", async () => {
  await using screen = await render(<Timeline chatEnd={null} />);
  const last = screen.getByText(/^Line 11\./);
  await expect.element(last).toBeVisible();
  await aMoment();
  const top = () => Math.round(last.element().getBoundingClientRect().top);
  const before = top();
  const list = document.querySelector<HTMLElement>(".messages-timeline-scroll")!;
  const height = list.scrollHeight;
  await screen.rerender(<Timeline chatEnd={<div style={{ height: 120 }}>The end</div>} />);
  await expect.poll(() => list.scrollHeight).toBe(height + 120);
  await aMoment();
  expect(top()).toBe(before);
  await screen.rerender(<Timeline chatEnd={null} />);
  await expect.poll(() => list.scrollHeight).toBe(height);
  await aMoment();
  expect(top()).toBe(before);
});
