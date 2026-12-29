// The chat of a step in our panel: the app's own chat, or its lines alone when nobody can write.
import { scopeThreadRef } from "@combraton-base/client-runtime/environment";
import { threadRuntimeIsActive } from "@combraton-base/client-runtime/state/shell";
import { type EnvironmentId, type ScopedThreadRef, ThreadId } from "@combraton-base/contracts";
import { turnItemDetailRevision } from "@combraton-base/client-runtime/work-log/item-detail";
import type { Host } from "@combraton/web";
import { type ComponentProps, lazy, Suspense, useState } from "react";

import { ExpandedImageDialog } from "../components/chat/ExpandedImageDialog";
import type { ExpandedImagePreview } from "../components/chat/ExpandedImagePreview";
import type { TurnItemSource } from "../components/chat/timelineRowContext";
import { useThreadHistory, useThreadProjection, useThreadShell } from "../state/entities";
import { orchestrationEnvironment } from "../state/orchestration";
import { useTurnItemDetail } from "../state/queries";
import { threadEnvironment } from "../state/threads";
import { useAtomCommand } from "../state/use-atom-command";
import { historyControlsOf, isWhole } from "./chatHistory";
import { problemsOf } from "./chatProblems";
import { type ChatFilter, ChatFilterContext, FoundLines, showsAll } from "./FoundLines";
import { RoundsOfChat } from "./RoundLine";
import { useIsStepChat } from "./stepBox";
import { useStepMessage } from "./stepMessage";
import { StepWorkContext } from "./StepWork";

// The chat brings a lot of code, and most of our screens show none.
const ChatPane = lazy(() => import("../components/workflows/WorkflowThreadPane"));
const Lines = lazy(async () => ({
  default: (await import("../components/chat/ReadOnlyThreadTimeline")).ReadOnlyThreadTimeline,
}));

type ChatProblemsProps = ComponentProps<Host["ChatProblems"]>;

const noAttachments = () => new Map<string, string>();
const nothing = () => null;

// A row that is opened asks the thread's own server for the whole of its output.
const sourceOf = (environmentId: EnvironmentId): TurnItemSource => ({
  detail: (input) => orchestrationEnvironment.turnItem({ environmentId, input }),
});

function LinesToRead({
  threadRef,
  filter,
}: {
  readonly threadRef: ScopedThreadRef;
  readonly filter: ChatFilter;
}) {
  const { environmentId, threadId } = threadRef;
  const projection = useThreadProjection(threadRef)?.projection;
  const history = useThreadHistory(threadRef);
  const loadEarlier = useAtomCommand(threadEnvironment.loadEarlierHistory, {
    label: "load earlier thread history",
    reportFailure: false,
  });
  const [image, setImage] = useState<ExpandedImagePreview | null>(null);
  const isStep = useIsStepChat(environmentId, threadId);
  if (!projection) return null;
  const items = projection.visibleTurnItems;
  return (
    <StepWorkContext value={isStep}>
      <RoundsOfChat threadRef={threadRef} isWhole={showsAll(filter)}>
        <FoundLines {...{ threadRef, items, filter }} whole={isWhole(history, items)}>
          {(visibleTurnItems, key) => (
            <Lines
              key={key}
              // The timeline remembers where the person was, by this key.
              threadKey={key}
              projection={{ ...projection, visibleTurnItems }}
              historyControls={historyControlsOf(history, threadId, (input) =>
                loadEarlier({ environmentId, input }),
              )}
              turnItemSource={sourceOf(environmentId)}
              attachmentUrls={noAttachments}
              onImageExpand={setImage}
              onFileOpen={nothing}
              renderHtmlRender={nothing}
            >
              {nothing}
            </Lines>
          )}
        </FoundLines>
        {image ? <ExpandedImageDialog preview={image} onClose={() => setImage(null)} /> : null}
      </RoundsOfChat>
    </StepWorkContext>
  );
}

/** The chat of a step, showing the lines that are asked for. */
export function StepChat({
  environmentId,
  chatId,
  show,
  query = "",
  asked = 0,
  askedAbove,
  readOnly = false,
  step = null,
}: ComponentProps<Host["StepChat"]> & { readonly environmentId: EnvironmentId }) {
  const threadRef = scopeThreadRef(environmentId, ThreadId.make(chatId));
  const filter: ChatFilter = { show, query, asked, askedAbove };
  useStepMessage(threadRef, readOnly ? null : step);
  return (
    <Suspense fallback={null}>
      {readOnly ? (
        <LinesToRead threadRef={threadRef} filter={filter} />
      ) : (
        <ChatFilterContext value={filter}>
          <ChatPane viaEnvironmentId={environmentId} threadRef={threadRef} />
        </ChatFilterContext>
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
  const history = useThreadHistory(threadRef);
  const items = useThreadProjection(threadRef)?.projection.visibleTurnItems ?? [];
  const whole = isWhole(history, items);
  const found = problemsOf(items);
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

/** Hands the newest turn of a chat to what waits for its answer. */
export function ChatTurnOf({
  environmentId,
  chatId,
  children,
}: ComponentProps<Host["ChatTurnOf"]> & { readonly environmentId: EnvironmentId }) {
  const shell = useThreadShell(
    chatId === null ? null : scopeThreadRef(environmentId, ThreadId.make(chatId)),
  );
  const run = shell?.latestRun ?? null;
  return children(
    run === null ? null : { id: run.runId, isOver: !threadRuntimeIsActive(shell?.runtime) },
  );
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
