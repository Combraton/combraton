// What comes under the last answer of a chat never moves what is above it.
import { EnvironmentId, MessageId } from "@combraton-base/contracts";
import type { LegendListRef } from "@legendapp/list/react";
import { type ComponentProps, useRef, useState } from "react";
import { expect, it } from "vite-plus/test";

import "../index.css";
import { render } from "../../test/render";
import { MessagesTimeline } from "../components/chat/MessagesTimeline";
import { aMoment } from "./liveExample";

const at = "2026-12-25T10:00:00.000Z";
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
