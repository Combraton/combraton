// The list of the log of all steps. It draws only what is in sight, like the app's own timeline.
import type { EnvironmentId } from "@combraton-base/contracts";
import { DayLine, LinesFound, type LogProps } from "@combraton/web";
import { LegendList, type LegendListRef } from "@legendapp/list/react";
import { useDeferredValue, useEffect, useRef, useState } from "react";

import { ExpandedImageDialog } from "../../components/chat/ExpandedImageDialog";
import type { ExpandedImagePreview } from "../../components/chat/ExpandedImagePreview";
import { McpServerIconsProvider } from "../../components/chat/McpServerIconsContext";
import { ScrollToEndButton } from "../../components/chat/TimelineOverlays";
import {
  TimelineRowActivityCtx,
  type TimelineRowActivityState,
  type WorkGroupViewState,
} from "../../components/chat/timelineRowContext";
import { TooltipProvider } from "../../components/ui/tooltip";
import { notSearched } from "../chatSearch";
import { Marked, useHeldBack } from "../FoundLines";
import { ChatLine, type LineSettings } from "./ChatLine";
import { lookedThrough } from "./chatLogRows";
import { createLogRows, type LogRow } from "./logRows";
import { ClosedChat, HeldLines } from "./MissingLines";
import { useFollowsEnd } from "./useFollowsEnd";
import { useLogChats } from "./useLogChats";
import { useNewLines } from "./useNewLines";
import { useOpensAtEnd } from "./useOpensAtEnd";

// What works now stands at the end of the log, so no line of a chat shows that it works.
const quiet: TimelineRowActivityState = {
  isWorking: false,
  isCompacting: false,
  isRevertingCheckpoint: false,
  awaitingUser: false,
  isPreparingWorktree: false,
  providerStartingLabel: null,
  providerStarting: null,
  latestRunId: null,
  backgroundWorktreeSetup: null,
  liveAnswerPreview: null,
};

const followsEnd = {
  animated: false,
  on: { dataChange: true, footerLayout: true, itemLayout: true, layout: true },
} as const;
const newView = (): WorkGroupViewState => ({
  scrollPositions: new Map(),
  expandedEntries: new Set(),
});
const keyOf = (row: LogRow) => row.key;
const typeOf = (row: LogRow) => (row.kind === "chat" ? (row.rows[0]?.kind ?? "chat") : row.kind);

function useOpenGroups() {
  const [openGroups, setOpenGroups] = useState<ReadonlySet<string>>(new Set());
  const onGroup = (groupId: string) =>
    setOpenGroups((before) => {
      const now = new Set(before);
      if (!now.delete(groupId)) now.add(groupId);
      return now;
    });
  return { openGroups, onGroup };
}

// Brings the line that was asked for into view and gives it the focus, once for each time it is asked for.
function useGoTo(
  list: { current: LegendListRef | null },
  rows: readonly LogRow[],
  goTo: LogProps["goTo"],
) {
  const key = goTo?.key ?? "";
  const index = goTo === null ? -1 : rows.findIndex(({ key }) => key === goTo.key);
  const asked = goTo?.asked ?? 0;
  const went = useRef(0);
  // oxlint-disable-next-line combraton/no-unreasoned-state-sync -- scrolls the list, which only its own handle can do
  useEffect(() => {
    if (index < 0 || went.current === asked) return;
    went.current = asked;
    const there = list.current;
    void there?.scrollToIndex({ index, animated: false, viewPosition: 0.3 }).then(() => {
      const box = there.getScrollableNode() as HTMLElement;
      const line = box.querySelector<HTMLElement>(`[data-timeline-row-id="${CSS.escape(key)}"]`);
      line?.focus({ preventScroll: true });
    });
  }, [list, index, asked, key]);
}

interface LineProps {
  readonly row: LogRow;
  readonly settings: LineSettings;
  readonly onSight: (chatId: string, isInSight: boolean) => void;
  readonly onLoad: (heldKey: string) => void;
}

function Inside({ row, settings, onSight, onLoad }: LineProps) {
  if (row.kind === "day") return <DayLine at={row.at} />;
  if (row.kind === "own") return row.line.node;
  if (row.kind === "closed") return <ClosedChat row={row} onSight={onSight} />;
  if (row.kind === "held") {
    const { key, chat, count, ask } = row;
    const { environmentId } = settings;
    const of = `“${chat.name}”`;
    return <HeldLines {...{ environmentId, of, count, ask }} onLoad={() => onLoad(key)} />;
  }
  return <ChatLine row={row} settings={settings} />;
}

function Line({ lane, ...props }: LineProps & { readonly lane: string }) {
  const { key } = props.row;
  return (
    <div
      className={`${lane} outline-none data-found:[&>*]:outline-2 data-found:[&>*]:-outline-offset-2 data-found:[&>*]:outline-ring`}
      data-timeline-row-id={key}
      data-found={key === props.settings.found || undefined}
      tabIndex={-1}
    >
      <Inside {...props} />
    </div>
  );
}

const nothing: readonly never[] = [];

// The rows for what is asked, and what the search could not look at.
function useRows(
  {
    chats,
    lines,
    own,
    show,
    query: typed,
  }: Pick<LogProps, "chats" | "lines" | "own" | "show" | "query">,
  environmentId: EnvironmentId,
) {
  // The letters stay quick to type while the lines follow.
  const query = useDeferredValue(typed.trim());
  const isFiltered = show !== "everything" || query !== "";
  const { loaded, onSight } = useLogChats(environmentId, chats, isFiltered);
  const searched = query === "" ? nothing : loaded.flatMap((one) => lookedThrough(one, show));
  const held = useHeldBack({ environmentId }, searched, query);
  const [toRows] = useState(createLogRows);
  const made = toRows({ chats: loaded, lines, own, show, query, read: held.read });
  const outputs = lines.filter(({ isCut }) => isCut).length;
  const gaps = query === "" ? null : { ...notSearched(searched, held), outputs };
  return { ...made, query, gaps, onSight };
}

type ListProps = Pick<LogProps, "goTo" | "lane" | "children"> & {
  readonly environmentId: EnvironmentId;
  readonly rows: readonly LogRow[];
  readonly onSight: (chatId: string, isInSight: boolean) => void;
  readonly onImage: (image: ExpandedImagePreview) => void;
};

function List({ environmentId, rows, goTo, lane, onSight, onImage, children }: ListProps) {
  const list = useRef<LegendListRef | null>(null);
  const [isAtEnd, setIsAtEnd] = useState(true);
  const [view] = useState(newView);
  const settings: LineSettings = {
    ...useOpenGroups(),
    found: goTo?.key ?? null,
    environmentId,
    view,
    listRef: list,
    onImage,
  };
  useGoTo(list, rows, goTo);
  const follows = useFollowsEnd(list);
  const { onReady } = useOpensAtEnd(list, goTo !== null || !follows);
  const { onLoad, isFixed } = useNewLines(list, rows);
  return (
    <>
      <LegendList<LogRow>
        ref={list}
        data={rows}
        extraData={settings}
        keyExtractor={keyOf}
        getItemType={typeOf}
        renderItem={({ item }) => <Line {...{ lane, settings, onSight, onLoad }} row={item} />}
        recycleItems={false}
        estimatedItemSize={30}
        initialScrollAtEnd
        onLoad={onReady}
        maintainScrollAtEnd={follows && followsEnd}
        maintainScrollAtEndThreshold={0.1}
        maintainVisibleContentPosition={{ data: true, size: true, shouldRestorePosition: isFixed }}
        onScroll={() => setIsAtEnd(list.current?.getState().isAtEnd ?? true)}
        tabIndex={-1}
        className="scrollbar-gutter-both h-full min-h-0 overflow-x-hidden overscroll-y-contain [overflow-anchor:none]"
        ListFooterComponent={<div className={`${lane} pb-3`}>{children}</div>}
      />
      {isAtEnd ? null : (
        <ScrollToEndButton
          bottom={4}
          summary={null}
          onScrollToEnd={() => void list.current?.scrollToEnd({ animated: false })}
        />
      )}
    </>
  );
}

/** The lines of all steps with what stands above and below them. */
export default function RunLines({
  environmentId,
  goTo,
  lane,
  children,
  ...asked
}: LogProps & { readonly environmentId: EnvironmentId }) {
  const { show } = asked;
  const { rows, count, whole, state, query, gaps, onSight } = useRows(asked, environmentId);
  const [image, setImage] = useState<ExpandedImagePreview | null>(null);
  return (
    <McpServerIconsProvider environmentId={environmentId}>
      <TooltipProvider>
        <TimelineRowActivityCtx value={quiet}>
          <div className={lane}>
            <LinesFound {...{ show, query, count, whole, state, gaps }} of="this run" />
          </div>
          {/* With large text on a small screen the page scrolls, and a part of the log stays open. */}
          <div className="flex min-h-64 flex-1 basis-0 flex-col">
            <Marked query={query}>
              <List
                // Another question is another list, which begins at its own end.
                key={`${show} ${query}`}
                {...{ environmentId, rows, goTo, lane, onSight }}
                onImage={setImage}
              >
                {children}
              </List>
            </Marked>
          </div>
          {image ? <ExpandedImageDialog preview={image} onClose={() => setImage(null)} /> : null}
        </TimelineRowActivityCtx>
      </TooltipProvider>
    </McpServerIconsProvider>
  );
}
