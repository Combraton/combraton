// Every command that Run starts is read once: on its card, or in the strip where the card does not
// show it whole. Until then the bar names it and leads there.
import type { Workflow } from "@combraton/drawing";
import type { WorkView } from "@combraton/drawing/views";
import { createContext, type ReactNode, type RefObject, use, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { type ShowCard, ShowCardContext } from "../drawing/show-card.ts";
import { useDrawingEdits } from "../edit/use-drawing-edits.ts";
import { Button } from "../parts/button.tsx";
import { CommandList, isWholeOnCard } from "../parts/command-list.tsx";
import { counted } from "../receipt/words.ts";
import { bringIntoSight, isReadable, sightOf } from "./clear-sight.ts";
import {
  type Command,
  commandsOf,
  nextEnd,
  type Seen,
  unreadOf,
  withSight,
} from "./read-commands.ts";
import { useLooks } from "./use-looks.ts";

interface ToRead {
  readonly count: number;
  /** Leads to the first one: to its first line, and then to its last. */
  readonly show: () => void;
}
const ToReadContext = createContext<ToRead>({ count: 0, show: () => undefined });

// Where a command can be read whole now: in the strip, or else on its card.
function placeOf(page: Element, { stepId, text }: Command): HTMLElement | null {
  const id = CSS.escape(stepId);
  const place =
    page.querySelector<HTMLElement>(`[data-command="${id}"] code`) ??
    (isWholeOnCard(stepId) ? page.querySelector<HTMLElement>(`[data-command-line="${id}"]`) : null);
  // A moment after a change the page may still show the old one.
  return place?.textContent === text ? place : null;
}

const none: readonly Command[] = [];

// The commands that are to be read, and the way to the first one.
function useToRead(
  { work, isDraft }: { readonly work: WorkView; readonly isDraft: boolean },
  page: RefObject<HTMLElement | null>,
  showCard: RefObject<ShowCard | null>,
): ToRead {
  const { drawing } = useDrawingEdits(work);
  const [seen, setSeen] = useState<Seen>(new Map());
  // The steps that the bar speaks of: only after a look, so that nothing comes up for a moment.
  const [named, setNamed] = useState("");
  const canRun = isDraft && work.state === "draft" && drawing !== null;
  const commands = canRun ? commandsOf(drawing.workflow, drawing.values) : none;
  const unread = unreadOf(commands, seen);
  useLooks(page, unread.length > 0, (element) => {
    const next = unread.reduce((all, command) => {
      const place = placeOf(element, command);
      return place ? withSight(all, command, sightOf(place, element)) : all;
    }, seen);
    setSeen(next);
    setNamed(JSON.stringify(unreadOf(commands, next).map(({ stepId }) => stepId)));
  });
  const steps = new Set<string>(named === "" ? [] : JSON.parse(named));
  const toRead = unread.filter(({ stepId }) => steps.has(stepId));
  const [first] = toRead;
  const show = () => {
    const element = page.current;
    const place = first && element ? placeOf(element, first) : null;
    if (!first || !element || !place) return;
    // The drawing has its new size before anything is measured.
    if (!isReadable(place)) flushSync(() => showCard.current?.(first.stepId));
    const end = nextEnd(first, seen);
    bringIntoSight(place, element, end);
    // Told at once, so that a second press goes on from here.
    const now = { first: false, last: false, [end]: sightOf(place, element)[end] };
    setSeen(withSight(seen, first, now));
    // On a card its button has the keyboard.
    const card = place.closest("[data-step]")?.querySelector("button");
    (card ?? place).focus({ preventScroll: true });
  };
  return { count: toRead.length, show };
}

/** Goes around a drawing with its strip and its bar, and knows which commands were read there. */
export function CommandsInSight({
  work,
  isDraft,
  children,
}: {
  readonly work: WorkView;
  /** Nothing has run, and Run will start what is drawn. */
  readonly isDraft: boolean;
  readonly children: ReactNode;
}) {
  const page = useRef<HTMLDivElement>(null);
  const showCard = useRef<ShowCard>(null);
  const toRead = useToRead({ work, isDraft }, page, showCard);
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
