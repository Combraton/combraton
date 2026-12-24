import type { WorkRow } from "@combraton/drawing/views";
import { ArchiveIcon, ChevronRightIcon } from "lucide-react";
import { useState } from "react";

import { Badge, DrawingIcon, StateWord, workLook } from "../parts/index.ts";
import { WholeName } from "../parts/whole-name.tsx";
import { canArchive, progressWords } from "./rows.ts";

const rowLook =
  "flex w-full cursor-pointer rounded-md text-left text-sidebar-foreground outline-none hover:bg-sidebar-row-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset aria-[current=page]:bg-sidebar-row-active";

// The arrow keys of the sidebar go from one of these names to the next.
const rowKey = (workId: string) => `work:${workId}`;

interface WorkItemProps {
  readonly row: WorkRow;
  /** `null` where the project is already the heading above. */
  readonly projectName: string | null;
  /** Whether this work is the page on screen. */
  readonly open: boolean;
  readonly openChatId: string | null;
  readonly onOpenWork: () => void;
  readonly onOpenChat: (chatId: string) => void;
  /** The app archives it, offers to undo that, and says why when the server refuses. */
  readonly onArchive: () => void;
}

/** One piece of work in the sidebar. Its agents' chats are folded under it. */
export function WorkItem({
  row,
  projectName,
  open,
  openChatId,
  onOpenWork,
  onOpenChat,
  onArchive,
}: WorkItemProps) {
  const [unfolded, setUnfolded] = useState<boolean | null>(null);
  const chatOpen = row.chats.some((chat) => chat.chatId === openChatId);
  const showChats = unfolded ?? chatOpen;
  return (
    <li className="list-none py-0.5" data-work-row={row.workId}>
      <div className="group/work relative">
        <WorkButton row={row} projectName={projectName} open={open} onOpenWork={onOpenWork} />
        {row.chats.length === 0 ? null : (
          <button
            type="button"
            aria-label={`Chats of ${row.title}`}
            data-sidebar-action-for={rowKey(row.workId)}
            aria-expanded={showChats}
            onClick={() => setUnfolded(!showChats)}
            className="absolute top-1.5 right-1.5 flex size-6 cursor-pointer items-center justify-center rounded-md text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
          >
            <ChevronRightIcon aria-hidden className={`size-4 ${showChats ? "rotate-90" : ""}`} />
          </button>
        )}
        {canArchive(row.state) ? <ArchiveButton row={row} onArchive={onArchive} /> : null}
      </div>
      {showChats ? <WorkChats row={row} openChatId={openChatId} onOpenChat={onOpenChat} /> : null}
    </li>
  );
}

// As on a chat, it comes with the pointer and with the keyboard. It stands left of the fold.
function ArchiveButton({ row, onArchive }: Pick<WorkItemProps, "row" | "onArchive">) {
  return (
    <button
      type="button"
      aria-label={`Archive ${row.title}`}
      data-sidebar-action-for={rowKey(row.workId)}
      onClick={onArchive}
      className={`pointer-events-none absolute top-1.5 flex size-6 cursor-pointer items-center justify-center rounded-md text-muted-foreground opacity-0 outline-none group-has-focus-visible/work:pointer-events-auto group-has-focus-visible/work:opacity-100 group-any-hover/work:pointer-events-auto group-any-hover/work:opacity-100 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset ${row.chats.length === 0 ? "right-1.5" : "right-8"}`}
    >
      <ArchiveIcon aria-hidden className="size-3.5" />
    </button>
  );
}

function WorkButton({
  row,
  projectName,
  open,
  onOpenWork,
}: Pick<WorkItemProps, "row" | "projectName" | "open" | "onOpenWork">) {
  const words = [projectName, progressWords(row)].filter((word) => word !== null).join(" · ");
  return (
    <WholeName name={row.title}>
      <button
        type="button"
        data-sidebar-row={rowKey(row.workId)}
        aria-current={open ? "page" : undefined}
        onClick={onOpenWork}
        className={`${rowLook} flex-col gap-0.5 px-(--sidebar-row-content-inset) py-(--sidebar-content-inset)`}
      >
        <span
          className={`flex w-full min-w-0 items-center gap-1.5 pr-7 ${canArchive(row.state) && row.chats.length > 0 ? "group-has-focus-visible/work:pr-14 group-any-hover/work:pr-14" : ""}`}
        >
          <DrawingIcon className="size-4 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1 truncate text-sm font-medium">{row.title}</span>
        </span>
        <span className="flex w-full min-w-0 items-center gap-2 text-xs text-secondary-label">
          <span className="min-w-0 flex-1 truncate">{words}</span>
          <StateWord {...workLook(row.state)} />
          {row.requests > 0 ? <Badge look="needsYou">{row.requests}</Badge> : null}
        </span>
      </button>
    </WholeName>
  );
}

function WorkChats({
  row,
  openChatId,
  onOpenChat,
}: Pick<WorkItemProps, "row" | "openChatId" | "onOpenChat">) {
  return (
    <ul className="ms-4 border-l ps-1">
      {row.chats.map((chat) => (
        <li key={chat.chatId} className="list-none">
          <button
            type="button"
            data-sidebar-row={`${rowKey(row.workId)}:${chat.chatId}`}
            data-sidebar-parent={rowKey(row.workId)}
            aria-current={chat.chatId === openChatId ? "page" : undefined}
            onClick={() => onOpenChat(chat.chatId)}
            className={`${rowLook} px-2 py-1 text-xs`}
          >
            <span className="min-w-0 truncate">{chat.name}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
