// One line of a chat in the log of all steps. The app's own timeline draws it, so that it looks as it
// does in the chat. Beside it stands what the timeline shows only when a line is opened.
import { scopedThreadKey, scopeThreadRef } from "@combraton-base/client-runtime/environment";
import {
  type EnvironmentId,
  type OrchestrationV2TurnItem,
  ThreadId,
} from "@combraton-base/contracts";
import { HowItEnded, LinesChanged, LogRow, NeverEnded, useHost, Who } from "@combraton/web";
import * as DateTime from "effect/DateTime";
import type { ReactNode } from "react";

import type { ExpandedImagePreview } from "../../components/chat/ExpandedImagePreview";
import { TimelineRowContent } from "../../components/chat/MessagesTimeline";
import {
  TimelineRowCtx,
  type TimelineRowSharedState,
  type WorkGroupViewState,
} from "../../components/chat/timelineRowContext";
import { useTheme } from "../../hooks/useTheme";
import { problemsOf } from "../chatProblems";
import { type ChatRow, rowsForEntries } from "./chatLogRows";

/** What the lines of a log keep while they scroll out of sight, and what a click in one does. */
export interface LineSettings {
  readonly environmentId: EnvironmentId;
  /** The line that "Go to it" led to, which stands out. */
  readonly found: string | null;
  readonly openGroups: ReadonlySet<string>;
  readonly onGroup: (groupId: string) => void;
  readonly view: WorkGroupViewState;
  readonly listRef: TimelineRowSharedState["listRef"];
  readonly onImage: (image: ExpandedImagePreview) => void;
}

const ignore = () => undefined;
const nothingWaits: TimelineRowSharedState["pendingApprovals"] = new Map();
const none: ReadonlySet<never> = new Set();

// All that would change the chat is left out. Who wants that opens the chat of the step.
const readOnly = {
  pendingApprovals: nothingWaits,
  respondingRequestIds: [],
  canOperateThread: false,
  onRespondToApproval: undefined,
  citationRequest: null,
  onReplyToResponse: undefined,
  timestampFormat: "locale",
  markdownCwd: undefined,
  skills: [],
  runs: [],
  onRevertToTurnCount: ignore,
  onUseArtifactTemplate: ignore,
  onSendAppMessage: undefined,
  onAppFullscreenChange: ignore,
  onRunShellCommand: undefined,
  findActive: false,
  onOpenToolDiff: undefined,
  renderHtmlRender: undefined,
  turnItemSource: undefined,
  workflowOpening: null,
  onForkFromRun: undefined,
  onToggleTurnFold: ignore,
  onToggleAttemptFold: ignore,
  onFileOpen: ignore,
  onFileDownload: ignore,
  openPullRequest: ignore,
  onToggleWorkEntry: ignore,
  onCancelWorktreeSetup: null,
  retryableWorkspacePreparationRunIds: none,
  onRetryWorkspacePreparation: null,
  onWorktreeSetupWorkLocally: null,
  onOpenWorktreeSetupTerminal: null,
} satisfies Partial<TimelineRowSharedState>;

function InItsChat({
  row: {
    chat: { chatId },
    folder,
  },
  settings,
  children,
}: {
  readonly row: ChatRow;
  readonly settings: LineSettings;
  readonly children: ReactNode;
}) {
  const { environmentId, listRef, view, onGroup, onImage } = settings;
  const { openChat } = useHost();
  const { resolvedTheme } = useTheme();
  const threadRef = scopeThreadRef(environmentId, ThreadId.make(chatId));
  return (
    <TimelineRowCtx
      value={{
        ...readOnly,
        threadRef,
        workspaceRoot: folder ?? undefined,
        routeThreadKey: scopedThreadKey(threadRef),
        activeThreadEnvironmentId: environmentId,
        listRef,
        resolvedTheme,
        workGroupViewState: view,
        onToggleWorkGroup: onGroup,
        onImageExpand: onImage,
        onOpenThread: (threadId) => openChat(threadId),
      }}
    >
      {children}
    </TimelineRowCtx>
  );
}

const lasted = ({ startedAt, completedAt }: OrchestrationV2TurnItem): number | null =>
  startedAt && completedAt
    ? DateTime.toEpochMillis(completedAt) - DateTime.toEpochMillis(startedAt)
    : null;

/** The path of a file from the folder of its run on. */
export const inFolder = (file: string, folder: string | null): string =>
  folder !== null && file.startsWith(`${folder}/`) ? file.slice(folder.length + 1) : file;

// How a command ended, or how much an edit changed.
function Facts({
  item,
  folder,
}: {
  readonly item: OrchestrationV2TurnItem;
  readonly folder: string | null;
}) {
  // The word that a run was stopped has that status too, and is itself no work that was cut short.
  if (item.type === "run_interrupt_request" || item.type === "run_interrupt_result") return null;
  if (item.status === "interrupted") return <NeverEnded />;
  if (item.type === "command_execution") {
    return <HowItEnded exitCode={item.exitCode ?? null} milliseconds={lasted(item)} />;
  }
  if (item.type !== "file_change") return null;
  const { fileName, additions, deletions } = item;
  // An open edit says it itself.
  return (
    <span className="contents group-has-[[aria-expanded=true]]/line:hidden">
      <LinesChanged file={inFolder(fileName, folder)} added={additions} removed={deletions} />
    </span>
  );
}

/** A line of a chat with its time and its step. */
export function ChatLine({
  row,
  settings,
}: {
  readonly row: ChatRow;
  readonly settings: LineSettings;
}) {
  const { chat, at, items, entries } = row;
  const [first] = items;
  const isGroup = entries.length > 1;
  const rows = isGroup ? rowsForEntries(entries, settings.openGroups) : row.rows;
  const isWrong = !isGroup && problemsOf(items).length > 0;
  return (
    <LogRow at={at} wrong={isWrong} who={<Who stepId={chat.stepId} chatId={chat.chatId} />}>
      <div className="group/line flex min-w-0 flex-wrap items-start gap-x-2">
        <div className="min-w-32 flex-[0_1_auto] overflow-x-clip has-[[aria-expanded=true]]:flex-[1_1_100%] has-data-[timeline-row-kind=message]:flex-[1_1_100%] [&_[data-timeline-row-id]>.pb-2]:pb-0 [&_[data-timeline-row-id]]:pb-0">
          <InItsChat row={row} settings={settings}>
            {rows.map((one) => (
              <TimelineRowContent
                key={one.id}
                row={one.kind === "message" ? { ...one, showAssistantMeta: false } : one}
              />
            ))}
          </InItsChat>
        </div>
        {isGroup || !first ? null : (
          <span className="flex min-h-6.5 min-w-0 items-center gap-2 empty:hidden">
            <Facts item={first.item} folder={row.folder} />
          </span>
        )}
      </div>
    </LogRow>
  );
}
