import { HandIcon } from "lucide-react";

import { Badge } from "../parts/index.ts";
import type { Waiting } from "./rows.ts";

/** At the top of the sidebar: how much waits for the person. It opens what has waited longest. */
export function WaitingItem({
  waiting,
  onOpen,
}: {
  readonly waiting: Waiting;
  readonly onOpen: () => void;
}) {
  return (
    <li className="list-none py-0.5" data-waiting-for-you>
      <button
        type="button"
        data-sidebar-row="waiting-for-you"
        onClick={onOpen}
        className="flex w-full cursor-pointer items-center gap-1.5 rounded-md px-(--sidebar-row-content-inset) py-(--sidebar-content-inset) text-left text-sm font-medium text-sidebar-foreground outline-none hover:bg-sidebar-row-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      >
        <HandIcon aria-hidden className="size-4 shrink-0 text-warning" />
        <span className="min-w-0 flex-1 truncate">Waiting for you</span>
        <Badge look="needsYou">{waiting.count}</Badge>
      </button>
    </li>
  );
}
