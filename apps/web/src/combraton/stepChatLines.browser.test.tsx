// Which chats of the app get the search of a step's chat, and which lines the app's timeline is given.
import "../index.css";

import { scopeThreadRef } from "@combraton-base/client-runtime/environment";
import {
  EnvironmentId,
  MessageId,
  type OrchestrationV2ProjectedTurnItem,
  ThreadId,
  TurnItemId,
} from "@combraton-base/contracts";
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import { RegistryProvider } from "@effect/atom-react";
import * as DateTime from "effect/DateTime";
import { use, useEffect } from "react";
import { describe, expect, it } from "vite-plus/test";

import { render } from "../../test/render";
import { environmentThreadDetails } from "../state/threads";
import { makeThreadProjectionFixture } from "../test-fixtures";
import { callsFor } from "./calls";
import { type ChatFilter, ChatFilterContext } from "./FoundLines";
import { StepChatLines } from "./StepChatLines";
import { StepWorkContext } from "./StepWork";

const at = DateTime.makeUnsafe("2026-12-24T10:00:00.000Z");
const threadId = ThreadId.make("chat");
const threadRef = scopeThreadRef(EnvironmentId.make("here"), threadId);
const said = (text: string, position: number): OrchestrationV2ProjectedTurnItem => {
  const id = TurnItemId.make(`line ${position}`);
  const none = { runId: null, nodeId: null, providerThreadId: null, providerTurnId: null };
  return {
    position,
    visibility: "local",
    sourceThreadId: threadId,
    sourceItemId: id,
    item: {
      ...none,
      id,
      threadId,
      nativeItemRef: null,
      parentItemId: null,
      ordinal: position,
      status: "completed",
      title: null,
      startedAt: at,
      completedAt: at,
      updatedAt: at,
      type: "assistant_message",
      messageId: MessageId.make(`message ${position}`),
      text,
      streaming: false,
    },
  };
};

const npmTest = {
  type: "command_execution",
  input: "npm test",
  output: "expiry sends twice",
  exitCode: 1,
} as const;

function Timeline({ onMount, children }: { onMount: () => void; children: string }) {
  useEffect(onMount, []);
  return <p>{children}</p>;
}

const shown = (given?: readonly unknown[]) => (given ? `${given.length} given` : "The whole chat");

// In the place of the app's timeline: how many lines it was given, or that it shows its own.
const page = (filter: ChatFilter | null) => (
  <ChatFilterContext value={filter}>
    <StepChatLines
      threadRef={threadRef}
      items={["The queue", "A parcel", "The queue again"].map(said)}
      entriesInput={{ optimisticMessages: [] }}
    >
      {(changes) => <p>{shown(changes?.timelineEntries)}</p>}
    </StepChatLines>
  </ChatFilterContext>
);

it("gives the timeline only the lines that the panel asks for", async () => {
  await using screen = await render(page({ show: "everything", query: "queue", asked: 0 }));
  await expect.element(screen.getByText("2 given")).toBeVisible();
  await screen.rerender(page({ show: "everything", query: "", asked: 0 }));
  await expect.element(screen.getByText("The whole chat")).toBeVisible();
});

it("leaves a chat that belongs to no step as it is", async () => {
  await using screen = await render(page(null));
  await expect.element(screen.getByText("The whole chat")).toBeVisible();
  await expect.element(screen.getByRole("searchbox")).not.toBeInTheDocument();
});

// The work of a step's chat stands open.
function Work() {
  return <p>{use(StepWorkContext) ? "Open" : "Folded"}</p>;
}

it("folds the work of a chat that belongs to no step, also in the panel beside a drawing", async () => {
  await using screen = await render(
    <ChatFilterContext value={{ show: "everything", query: "", asked: 0 }}>
      <StepChatLines threadRef={threadRef} items={[]} entriesInput={{ optimisticMessages: [] }}>
        {() => <Work />}
      </StepChatLines>
    </ChatFilterContext>,
  );
  await expect.element(screen.getByText("Folded")).toBeVisible();
});

describe("the page of a chat", () => {
  const here = EnvironmentId.make("with-work");
  // In the place of the server: the work of an example, whose agent failed in this chat.
  Object.assign(callsFor(here), callsOf("agent-failed"));
  const chatPage = (chatId: string | null, onMount = () => undefined as void) => (
    <StepChatLines
      threadRef={chatId === null ? null : scopeThreadRef(here, ThreadId.make(chatId))}
      items={["The queue", "A parcel", "The queue again"].map(said)}
      entriesInput={{ optimisticMessages: [] }}
    >
      {(changes) => <Timeline onMount={onMount}>{shown(changes?.timelineEntries)}</Timeline>}
    </StepChatLines>
  );

  it("keeps its one timeline when a draft becomes a chat, and when another chat is opened", async () => {
    let mounts = 0;
    const count = () => void (mounts += 1);
    await using screen = await render(chatPage(null, count));
    await screen.rerender(chatPage("one", count));
    await screen.rerender(chatPage("two", count));
    await screen.rerender(chatPage("agent-failed-chat-build", count));
    await expect.element(screen.getByRole("searchbox")).toBeVisible();
    expect(mounts).toBe(1);
  });

  it("does not take what was searched for along to the next chat", async () => {
    await using screen = await render(chatPage("agent-failed-chat-build"));
    await screen.getByRole("searchbox").fill("queue");
    await expect.element(screen.getByText("2 given")).toBeVisible();
    await screen.rerender(chatPage("two"));
    await expect.element(screen.getByText("The whole chat")).toBeVisible();
    await screen.rerender(chatPage("agent-failed-chat-build"));
    await expect.element(screen.getByRole("searchbox")).toHaveValue("");
  });

  it("says why its step failed, and leads to the lines that went wrong", async () => {
    const chatId = "agent-failed-chat-build";
    const thread = environmentThreadDetails.threadAtom(scopeThreadRef(here, ThreadId.make(chatId)));
    const { item, ...place } = said("", 3);
    const failed = { ...item, ...npmTest };
    const projection = {
      ...makeThreadProjectionFixture(),
      visibleTurnItems: [{ ...place, item: failed }],
    };
    const withChat = (of: string) => (
      <RegistryProvider initialValues={[[thread, { projection }]]}>{chatPage(of)}</RegistryProvider>
    );
    await using screen = await render(withChat(chatId));
    const box = screen.getByRole("region", { name: "What went wrong" });
    await expect.element(box.getByText(/Codex ended with an error/)).toBeVisible();
    await expect.element(screen.getByText("The whole chat")).toBeVisible();
    await box.getByRole("button", { name: "Go to it" }).click();
    const problems = screen.getByRole("button", { name: "Problems" });
    await expect.element(problems).toHaveAttribute("aria-pressed", "true");
    await expect.element(screen.getByText("The whole chat")).not.toBeInTheDocument();
    await screen.rerender(withChat("two"));
    await expect.element(box).not.toBeInTheDocument();
  });
});
