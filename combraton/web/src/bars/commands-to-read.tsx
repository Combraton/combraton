// Every command that Run starts is read once: on its card, or in the list where the card does not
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
  nextSpot,
  type Seen,
  unreadOf,
  withSight,
} from "./read-commands.ts";
import { useLooks } from "./use-looks.ts";

interface ToRead {
  readonly count: number;
  /** Leads to the first one: to its first line, and then to its last. */
  readonly show: () => void;
  /** The steps whose command is opened in the Plan. The others stand there on one line that is cut. */
  readonly opened: ReadonlySet<string>;
  readonly onOpened: (stepId: string, isOpen: boolean) => void;
}
const ToReadContext = createContext<ToRead>({
  count: 0,
  show: () => undefined,
  opened: new Set(),
  onOpened: () => undefined,
});

// Where a command can be read whole now: in the list, or else on its card. Nothing can be read there
// while a panel lies over it.
function placeOf(page: Element, { stepId, text }: Command): HTMLElement | null {
  const id = CSS.escape(stepId);
  const place =
    page.querySelector<HTMLElement>(`[data-command="${id}"] code`) ??
    (isWholeOnCard(stepId, text)
      ? page.querySelector<HTMLElement>(`[data-command-line="${id}"]`)
      : null);
  // A moment after a change the page may still show the old one.
  return place?.textContent === text && place.closest("[inert]") === null ? place : null;
}

const none: readonly Command[] = [];

interface Given {
  readonly work: WorkView;
  /** Nothing has run, and Run will start what is drawn. */
  readonly isDraft: boolean;
  /** Opens the Plan, where every command can be read whole. Left out where there is none. */
  readonly onPlan?: () => void;
}

// Which commands of the Plan are open, as long as the work is on the page.
function useOpened() {
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const onOpened = (stepId: string, isOpen: boolean) =>
    setOpened(
      (now) => new Set([...now].filter((one) => one !== stepId).concat(isOpen ? stepId : [])),
    );
  return { opened, onOpened };
}

// Brings the next part of a command that was not read yet into sight, with the keyboard there.
function goTo(
  place: HTMLElement,
  element: Element,
  showCard: ShowCard | null,
  command: Command,
  seen: Seen,
) {
  // The drawing has its new size before anything is measured.
  if (!isReadable(place)) flushSync(() => showCard?.(command.stepId));
  bringIntoSight(place, element, nextSpot(command, seen));
  // On a card its button has the keyboard.
  const card = place.closest("[data-step]")?.querySelector("button");
  (card ?? place).focus({ preventScroll: true });
}

// The commands that are to be read, and the way to the first one.
function useToRead(
  { work, isDraft, onPlan }: Given,
  page: RefObject<HTMLElement | null>,
  showCard: RefObject<ShowCard | null>,
): ToRead {
  const { drawing } = useDrawingEdits(work);
  const [seen, setSeen] = useState<Seen>(new Map());
  // The steps that the bar speaks of: only after a look, so that nothing comes up for a moment.
  const [named, setNamed] = useState("");
  const { opened, onOpened } = useOpened();
  // What the person asked for, and what is not on the page yet.
  const wanted = useRef<Command | null>(null);
  const canRun = isDraft && work.state === "draft" && drawing !== null;
  const commands = canRun ? commandsOf(drawing.workflow, drawing.values) : none;
  const unread = unreadOf(commands, seen);
  const look = (element: Element): Seen => {
    const { current: asked } = wanted;
    const asksFor = asked && placeOf(element, asked);
    if (asked && asksFor) {
      wanted.current = null;
      goTo(asksFor, element, showCard.current, asked, seen);
    }
    const next = unread.reduce((all, command) => {
      const place = placeOf(element, command);
      return place ? withSight(all, command, sightOf(place, element)) : all;
    }, seen);
    setSeen(next);
    setNamed(JSON.stringify(unreadOf(commands, next).map(({ stepId }) => stepId)));
    return next;
  };
  useLooks(page, unread.length > 0, look);
  const steps = new Set<string>(named === "" ? [] : JSON.parse(named));
  const count = unread.filter(({ stepId }) => steps.has(stepId)).length;
  const show = () => {
    const element = page.current;
    if (!element) return;
    // What the last press showed counts, however quick this one is.
    const now = look(element);
    const [first] = unreadOf(commands, now);
    if (!first) return;
    const place = placeOf(element, first);
    if (place) return goTo(place, element, showCard.current, first, now);
    if (!onPlan) return;
    wanted.current = first;
    onOpened(first.stepId, true);
    onPlan();
  };
  return { count, show, opened, onOpened };
}

/** Goes around a drawing with all that stands beside it, and knows which commands were read there. */
export function CommandsInSight({ children, ...given }: Given & { readonly children: ReactNode }) {
  const page = useRef<HTMLDivElement>(null);
  const showCard = useRef<ShowCard>(null);
  const toRead = useToRead(given, page, showCard);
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

/** Which commands are open in the Plan. An open one is there whole, and can be read. */
export function useOpenedCommands(): Pick<ToRead, "opened" | "onOpened"> {
  const { opened, onOpened } = use(ToReadContext);
  return { opened, onOpened };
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
