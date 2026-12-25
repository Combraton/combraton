// The chat of a step in our panel: the app's own chat, or a part of it to read only.
import { scopeThreadRef } from "@combraton-base/client-runtime/environment";
import { type EnvironmentId, type ScopedThreadRef, ThreadId } from "@combraton-base/contracts";
import { turnItemDetailRevision } from "@combraton-base/client-runtime/work-log/item-detail";
import type { ChatShow, Host } from "@combraton/web";
import { type ComponentProps, lazy, Suspense, useState } from "react";

import { ExpandedImageDialog } from "../components/chat/ExpandedImageDialog";
import type { ExpandedImagePreview } from "../components/chat/ExpandedImagePreview";
import type { TurnItemSource } from "../components/chat/timelineRowContext";
import { useThreadHistory, useThreadProjection } from "../state/entities";
import { orchestrationEnvironment } from "../state/orchestration";
import { useTurnItemDetail } from "../state/queries";
import { threadEnvironment } from "../state/threads";
import { useAtomCommand } from "../state/use-atom-command";
import { historyControlsOf, isWhole } from "./chatHistory";
import { problemsOf, shownItems } from "./chatProblems";

// The chat brings a lot of code, and most of our screens show none.
const ChatPane = lazy(() => import("../components/workflows/WorkflowThreadPane"));
const Lines = lazy(async () => ({
  default: (await import("../components/chat/ReadOnlyThreadTimeline")).ReadOnlyThreadTimeline,
}));

type ChatProblemsProps = ComponentProps<Host["ChatProblems"]>;

const noAttachments = () => new Map<string, string>();
const nothing = () => null;

function SomeLines({
  threadRef,
  show,
  asked,
}: {
  readonly threadRef: ScopedThreadRef;
  readonly show: ChatShow;
  readonly asked: number;
}) {
  const { environmentId, threadId } = threadRef;
  const projection = useThreadProjection(threadRef)?.projection;
  const history = useThreadHistory(threadRef);
  const loadEarlier = useAtomCommand(threadEnvironment.loadEarlierHistory, {
    label: "load earlier thread history",
    reportFailure: false,
  });
  const [image, setImage] = useState<ExpandedImagePreview | null>(null);
  // A row that is opened asks the thread's own server for the whole of its output.
  const source: TurnItemSource = {
    detail: (input) => orchestrationEnvironment.turnItem({ environmentId, input }),
  };
  if (!projection) return null;
  const visibleTurnItems = shownItems(projection.visibleTurnItems, show);
  return (
    <>
      <Lines
        // The timeline remembers where the person was, by this key. A new ask starts at the end.
        threadKey={`step ${threadId} ${show} ${asked}`}
        projection={{ ...projection, visibleTurnItems }}
        historyControls={historyControlsOf(history, threadId, (input) =>
          loadEarlier({ environmentId, input }),
        )}
        turnItemSource={source}
        attachmentUrls={noAttachments}
        onImageExpand={setImage}
        onFileOpen={nothing}
        renderHtmlRender={nothing}
      >
        {nothing}
      </Lines>
      {image ? <ExpandedImageDialog preview={image} onClose={() => setImage(null)} /> : null}
    </>
  );
}

/** The chat of a step: all of it with its message box, or the part that was asked for. */
export function StepChat({
  environmentId,
  chatId,
  show,
  asked = 0,
  readOnly = false,
}: {
  readonly environmentId: EnvironmentId;
  readonly chatId: string;
  readonly show: ChatShow;
  readonly asked?: number;
  /** All of it, but without its message box. */
  readonly readOnly?: boolean;
}) {
  const threadRef = scopeThreadRef(environmentId, ThreadId.make(chatId));
  return (
    <Suspense fallback={null}>
      {show === "everything" && !readOnly ? (
        <ChatPane viaEnvironmentId={environmentId} threadRef={threadRef} />
      ) : (
        <SomeLines threadRef={threadRef} show={show} asked={asked} />
      )}
    </Suspense>
  );
}

function ProblemsOfChat({
  threadRef,
  children,
}: {
  readonly threadRef: ScopedThreadRef;
  readonly children: ChatProblemsProps["children"];
}) {
  const whole = isWhole(useThreadHistory(threadRef));
  const items = useThreadProjection(threadRef)?.projection.visibleTurnItems;
  const found = problemsOf(items ?? []);
  const last = found.at(-1);
  // A long output is held back by the server, and the last one is the one we show.
  const held =
    last?.from.item.type === "command_execution" && last.from.item.outputOmitted ? last.from : null;
  const detail = useTurnItemDetail(
    held && {
      environmentId: threadRef.environmentId,
      threadId: held.sourceThreadId,
      itemId: held.sourceItemId,
      revision: turnItemDetailRevision(held.item),
    },
  );
  const item = detail.data?.item;
  const output = item?.type === "command_execution" ? (item.output ?? null) : null;
  const problems = last && output !== null ? [...found.slice(0, -1), { ...last, output }] : found;
  return children(problems, whole);
}

/** Hands what went wrong in a step's chat to what shows it. */
export function ChatProblems({
  environmentId,
  chatId,
  children,
}: {
  readonly environmentId: EnvironmentId;
  readonly chatId: string | null;
  readonly children: ChatProblemsProps["children"];
}) {
  if (chatId === null) return children([], true);
  const threadRef = scopeThreadRef(environmentId, ThreadId.make(chatId));
  return <ProblemsOfChat threadRef={threadRef}>{children}</ProblemsOfChat>;
}
