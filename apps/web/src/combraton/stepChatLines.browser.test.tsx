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
import * as DateTime from "effect/DateTime";
import { expect, it } from "vite-plus/test";

import { render } from "../../test/render";
import { type ChatFilter, ChatFilterContext } from "./FoundLines";
import { StepChatLines } from "./StepChatLines";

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

// In the place of the app's timeline: how many lines it was given, or that it shows its own.
const page = (filter: ChatFilter | null) => (
  <ChatFilterContext value={filter}>
    <StepChatLines
      threadRef={threadRef}
      items={["The queue", "A parcel", "The queue again"].map(said)}
      entriesInput={{ optimisticMessages: [] }}
    >
      {(changes) => <p>{changes ? `${changes.timelineEntries.length} given` : "The whole chat"}</p>}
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
