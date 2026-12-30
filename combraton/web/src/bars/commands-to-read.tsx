// Every command that Run starts is read once: on its card, or in the list where the card does not
// show it whole. Until then the bar names it and leads there, and Run shows it and starts nothing.
import type { Workflow } from "@combraton/drawing";
import { createContext, type ReactNode, use, useRef } from "react";

import { type ShowCard, ShowCardContext } from "../drawing/show-card.ts";
import { Button } from "../parts/button.tsx";
import { CommandList } from "../parts/command-list.tsx";
import { counted } from "../receipt/words.ts";
import { type OfDraft, type ToRead, useToRead } from "./use-to-read.ts";

const ToReadContext = createContext<ToRead>({
  count: 0,
  isRead: true,
  unread: [],
  show: () => undefined,
  askFirst: () => true,
  asked: null,
  opened: new Set(),
  onOpened: () => undefined,
});

/** Goes around a drawing with all that stands beside it, and knows which commands were read there. */
export function CommandsInSight({
  children,
  ...draft
}: OfDraft & { readonly children: ReactNode }) {
  const page = useRef<HTMLDivElement>(null);
  const showCard = useRef<ShowCard>(null);
  const toRead = useToRead(draft, page, showCard);
  return (
    <ToReadContext value={toRead}>
      <ShowCardContext value={showCard}>
        <div ref={page} className="contents">
          {children}
        </div>
      </ShowCardContext>
    </ToReadContext>
  );
}

/** Which commands were read and are open in the Plan. An open one is there whole, and can be read. */
export const useCommandsToRead = (): ToRead => use(ToReadContext);

/** The commands that no card shows whole, right under the first line of the strip. */
export function StripCommands({
  workflow,
  values,
}: {
  readonly workflow: Workflow;
  readonly values: Readonly<Record<string, string>>;
}) {
  return (
    <div className="py-1.5 empty:hidden">
      <CommandList workflow={workflow} values={values} unseenOnly />
    </div>
  );
}

/** "1 command to read": in the bar until every command was read. It leads to the first one. */
export function CommandsToRead() {
  const { count, show } = use(ToReadContext);
  if (count === 0) return null;
  return (
    <Button size="small" className="@max-lg:px-1.5 @max-lg:text-xs" onClick={show}>
      {counted(count, "command")} to read
    </Button>
  );
}
