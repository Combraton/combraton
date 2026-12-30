import type { WorkRow } from "@combraton/drawing/views";
import { ArchiveIcon, ChevronRightIcon, ClockIcon } from "lucide-react";
import type { ReactNode } from "react";

import { DrawingIcon } from "../parts/index.ts";
import { useNow } from "../parts/use-now.ts";
import { WholeName } from "../parts/whole-name.tsx";
import { restLine } from "../schedule/schedule-rows.ts";
import { canArchive, progressWords, rowLook } from "./rows.ts";
import { sideNameLook, sideRowLook, SideLine, SideState } from "./side-line.tsx";
import { WorkChats } from "./work-chats.tsx";

interface WorkItemProps {
  readonly row: WorkRow;
  /** When it last changed, in the app's words that keep themselves up to date. */
  readonly time: ReactNode;
  /** Where it is, as far as no heading above says it: its project, its computer. */
  readonly places: readonly string[];
  /** The row of the heading above, for the arrow keys, when there is one. */
  readonly parentRow?: string;
  /** Whether this work is the page on screen. */
  readonly open: boolean;
  readonly openChatId: string | null;
  /** Whether its chats are unfolded, as the person left them. `null`: they never touched the arrow. */
  readonly unfolded: boolean | null;
  readonly onUnfold: (unfolded: boolean) => void;
  readonly onOpenWork: () => void;
  readonly onOpenChat: (chatId: string) => void;
  /** The app archives it, offers to undo that, and says why when the server refuses. */
  readonly onArchive: () => void;
}

/** One piece of work in the sidebar. Its agents' chats are folded under it. */
export function WorkItem(props: WorkItemProps) {
  const { row, open, openChatId, unfolded, onUnfold } = props;
  // The arrow keys of the sidebar go from one of these names to the next.
  const rowKey = `work:${row.workId}`;
  const chatOpen = row.chats.some((chat) => chat.chatId === openChatId);
  const showChats = unfolded ?? chatOpen;
  const isOpen = open || chatOpen;
  return (
    <li className={`list-none ${sideRowLook(isOpen)}`} data-work-row={row.workId}>
      <div
        className={`group/work relative flex items-center rounded-[0.5625rem] ${isOpen ? "" : "hover:bg-sidebar-row-hover"}`}
      >
        <WorkButton {...props} rowKey={rowKey} />
        {canArchive(row.state) ? <ArchiveButton {...props} rowKey={rowKey} /> : null}
        {row.chats.length === 0 ? null : (
          <button
            type="button"
            aria-label={`Chats of ${row.title}`}
            data-sidebar-action-for={rowKey}
            aria-expanded={showChats}
            onClick={() => onUnfold(!showChats)}
            className="me-[3px] flex h-8 w-6.5 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-border hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
          >
            <ChevronRightIcon aria-hidden className={`size-3.5 ${showChats ? "rotate-90" : ""}`} />
          </button>
        )}
      </div>
      {showChats ? <WorkChats {...props} rowKey={rowKey} /> : null}
    </li>
  );
}

// As on a chat, it comes with the pointer and with the keyboard, in the place of the time.
function ArchiveButton({
  row,
  rowKey,
  onArchive,
}: Pick<WorkItemProps, "row" | "onArchive"> & { readonly rowKey: string }) {
  return (
    <button
      type="button"
      aria-label={`Archive ${row.title}`}
      data-sidebar-action-for={rowKey}
      onClick={onArchive}
      className={`pointer-events-none absolute top-0.5 flex size-6 cursor-pointer items-center justify-center rounded-md text-muted-foreground opacity-0 outline-none group-has-focus-visible/work:pointer-events-auto group-has-focus-visible/work:opacity-100 group-any-hover/work:pointer-events-auto group-any-hover/work:opacity-100 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset ${row.chats.length === 0 ? "right-1" : "right-8"}`}
    >
      <ArchiveIcon aria-hidden className="size-3.5" />
    </button>
  );
}

function WorkButton({
  row,
  time,
  places,
  parentRow,
  open,
  onOpenWork,
  rowKey,
}: WorkItemProps & { readonly rowKey: string }) {
  const makesRoom = canArchive(row.state)
    ? "group-has-focus-visible/work:opacity-0 group-any-hover/work:opacity-0"
    : "";
  return (
    <WholeName name={row.title}>
      <button
        type="button"
        data-sidebar-row={rowKey}
        data-sidebar-parent={parentRow}
        aria-current={open ? "page" : undefined}
        onClick={onOpenWork}
        className="flex min-w-0 flex-1 cursor-pointer items-start gap-2 rounded-[0.5625rem] px-2 py-1.5 text-left text-sidebar-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      >
        <WorkWords row={row} time={time} places={places} timeLook={makesRoom} />
      </button>
    </WholeName>
  );
}

/** What a row says of a piece of work: its sign, name, time and state, or its schedule while it rests. */
export function WorkWords({
  row,
  time,
  places,
  timeLook = "",
}: Pick<WorkItemProps, "row" | "time" | "places"> & { readonly timeLook?: string }) {
  const now = useNow(row.schedule !== undefined, 60_000);
  const rest = restLine(row, now);
  return (
    <>
      <span className="flex w-4.5 shrink-0 justify-center pt-0.5">
        <DrawingIcon className="size-4 text-soft" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex flex-wrap items-baseline gap-x-2">
          <span className={sideNameLook}>{row.title}</span>
          <span className={`ms-auto shrink-0 text-xs text-muted-foreground ${timeLook}`}>
            {time}
          </span>
        </span>
        {rest === null ? (
          <SideLine
            state={<SideState look={rowLook(row)} />}
            words={[progressWords(row), ...places]}
          />
        ) : (
          <>
            {rest.look === null ? null : (
              <SideLine state={<SideState look={rest.look} />} words={[]} />
            )}
            <SideLine
              state={
                <span className="inline-flex items-start gap-1">
                  <ClockIcon aria-hidden className="mt-0.5 size-3 shrink-0" />
                  {rest.words}
                </span>
              }
              words={places}
            />
          </>
        )}
      </span>
    </>
  );
}
