// Which commands of a draft are still to be read, and the ways to them.
import type { WorkView } from "@combraton/drawing/views";
import { type RefObject, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { useCalls } from "../calls.ts";
import type { ShowCard } from "../drawing/show-card.ts";
import { whyNotSent } from "../edit/saving-words.ts";
import { useDrawingEdits } from "../edit/use-drawing-edits.ts";
import { isWholeOnCard } from "../parts/command-list.tsx";
import { counted } from "../receipt/words.ts";
import { bringIntoSight, isReadable, sightOf } from "./clear-sight.ts";
import { keepRead, readSoFar } from "./kept-reading.ts";
import {
  type Command,
  commandsOf,
  isBeingRead,
  lookAt,
  nextSpot,
  outOfSight,
  type Seen,
  unreadOf,
  withSight,
} from "./read-commands.ts";
import { isField, textOf } from "./typed-text.ts";
import { useLooks } from "./use-looks.ts";

/** What is left to read, for everything around a drawing. */
export interface ToRead {
  /** How many the person has to be led to. What is in clear sight now is not among them. */
  readonly count: number;
  /** Every command was in clear sight long enough, so the next press on Run starts. */
  readonly isRead: boolean;
  /** The steps whose command was not read yet. */
  readonly unread: readonly string[];
  /** Leads to the first one: to its first line, and then to its last. */
  readonly show: () => void;
  /** Says whether all are read. If not, it opens the others in the Plan and leads to the first one. */
  readonly askFirst: () => boolean;
  /** What the bar says after Run was pressed too early, or `null`. */
  readonly asked: string | null;
  /** The steps whose command is opened in the Plan. The others stand there on one line that is cut. */
  readonly opened: ReadonlySet<string>;
  readonly onOpened: (stepIds: readonly string[], isOpen: boolean) => void;
}

/**
 * Where a command can be read now, if it stands there as it will run. A moment after a change the page
 * may still show the old one, and nothing can be read while a panel lies over it.
 */
export const readableAt = (place: HTMLElement | null, { text }: Command) =>
  place && textOf(place) === text && place.closest("[inert]") === null ? place : null;

// In the Plan, or in the panel of the check.
const listedAt = (page: Element, stepId: string) =>
  page.querySelector<HTMLElement>(`[data-command="${CSS.escape(stepId)}"] :is(code, textarea)`);

const inPlan = (page: Element, command: Command) =>
  readableAt(listedAt(page, command.stepId), command);

// In the list, or else on its card where that shows it whole.
function placeOf(page: Element, command: Command): HTMLElement | null {
  const { stepId, text } = command;
  if (listedAt(page, stepId) !== null || !isWholeOnCard(stepId, text)) return inPlan(page, command);
  return readableAt(page.querySelector(`[data-command-line="${CSS.escape(stepId)}"]`), command);
}

// While the server does not have what is typed, it is not what Run would start. So nothing counts in
// the panel where it is typed, neither in the field nor below it.
function placeOfSaved(page: Element, command: Command): HTMLElement | null {
  const place = placeOf(page, command);
  return place?.closest("[data-typed]") ? null : place;
}

const none: readonly Command[] = [];

/** The draft whose commands are to be read. */
export interface OfDraft {
  readonly work: WorkView;
  /** Nothing has run, and Run will start what is drawn. */
  readonly isDraft: boolean;
  /** The person is asked whether it is to run again. Run then starts what the server has. */
  readonly isAgain?: boolean;
  /** The steps that can run. Left out where all of them do. */
  readonly steps?: ReadonlySet<string> | undefined;
  /** Opens the Plan, where every command can be read whole. */
  readonly onPlan: () => void;
}

// Which commands of the Plan are open, as long as the work is on the page.
function useOpened() {
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const onOpened: ToRead["onOpened"] = (stepIds, isOpen) =>
    setOpened(
      (now) =>
        new Set([...now].filter((one) => !stepIds.includes(one)).concat(isOpen ? stepIds : [])),
    );
  return { opened, onOpened };
}

/** Brings the next part of a command that was not read yet into sight, with the keyboard there. */
export function goTo(
  place: HTMLElement,
  element: Element,
  showCard: ShowCard | null,
  command: Command,
  seen: Seen,
) {
  // The drawing has its new size before anything is measured.
  if (!isReadable(place)) flushSync(() => showCard?.(command.stepId));
  bringIntoSight(place, element, nextSpot(command, seen));
  // In a field the keyboard would type, and the key for Run rests.
  if (isField(place)) return;
  // On a card its button has the keyboard.
  const card = place.closest("[data-step]")?.querySelector("button");
  (card ?? place).focus({ preventScroll: true });
}

/** What of these commands is in clear sight now, where `find` finds them. In another tab nobody reads. */
export function sightsOf(element: Element, commands: readonly Command[], find = placeOf) {
  const found = document.hidden
    ? []
    : commands.flatMap((command) => {
        const place = find(element, command);
        return place ? [{ command, sight: sightOf(place, element) }] : [];
      });
  return {
    at: performance.now(),
    sight: found.map(({ command, sight }) => [command, sight.lines] as const),
    isCovered: found.some(({ sight }) => sight.isCovered),
    isTooLow: found.some(({ sight }) => sight.isTooLow),
  };
}

type Places = readonly [page: RefObject<HTMLElement | null>, showCard: RefObject<ShowCard | null>];

// What was read of the draft so far. `look` counts what is in sight at this moment too.
function useSeen({ work, isDraft, isAgain = false, steps }: OfDraft, [page, showCard]: Places) {
  const calls = useCalls();
  const edits = useDrawingEdits(work);
  const isSaved = isAgain || (whyNotSent(edits) === null && edits.version === work.version);
  const [seen, setSeen] = useState(() => readSoFar(calls, work.workId));
  // Two looks can come before the page is drawn again, and the second goes on from the first.
  const last = useRef({ seen, clock: { time: 0, lookedAt: 0 } });
  // The steps that the bar speaks of: only after a look, so that nothing comes up for a moment.
  const [named, setNamed] = useState("");
  const [isTooLow, setTooLow] = useState(false);
  // What the person asked for, and what is not on the page yet.
  const wanted = useRef<Command | null>(null);
  const drawn = isAgain ? work : isDraft && work.state === "draft" ? edits.drawing : null;
  const commands = drawn?.workflow ? commandsOf(drawn.workflow, drawn.values, steps) : none;
  const unread = unreadOf(commands, seen);
  const look = (element: Element) => {
    const { current: asked } = wanted;
    const { seen: before, clock } = last.current;
    const asksFor = asked && inPlan(element, asked);
    if (asked && asksFor) {
      wanted.current = null;
      goTo(asksFor, element, showCard.current, asked, before);
    }
    const find = isSaved ? placeOf : placeOfSaved;
    const found = sightsOf(element, unreadOf(commands, before), find);
    const next = lookAt(clock, found.at);
    const now = withSight(before, found.sight, next.time);
    last.current = { seen: now, clock: next };
    setSeen(now);
    keepRead(calls, work.workId, now);
    setTooLow(found.isTooLow);
    // What is in sight right now needs no way to it, only time. Nor does what something lies over.
    if (!document.hidden && !found.isCovered) {
      setNamed(JSON.stringify(outOfSight(commands, now).map(({ stepId }) => stepId)));
    }
    return { now, isCovered: found.isCovered };
  };
  useLooks(page, unread.length > 0, (element) => {
    const { now, isCovered } = look(element);
    return isCovered || isBeingRead(now);
  });
  const outside = new Set<string>(named === "" ? [] : JSON.parse(named));
  const count = unread.filter(({ stepId }) => outside.has(stepId)).length;
  const want = (command: Command) => {
    wanted.current = command;
  };
  return { commands, count, unread: unread.map(({ stepId }) => stepId), isTooLow, look, want };
}

const askedWords = (count: number, isTooLow: boolean) =>
  isTooLow
    ? "This window is too small to read the commands that will run. Make it larger, or its letters smaller. Then press Run again."
    : `Read ${count === 1 ? "this command" : `these ${counted(count, "command")}`} first. Then press Run again.`;

/** The commands that are to be read, and the ways to them. */
export function useToRead(given: OfDraft, page: Places[0], showCard: Places[1]): ToRead {
  const { onPlan } = given;
  const { commands, count, unread, isTooLow, look, want } = useSeen(given, [page, showCard]);
  const isRead = unread.length === 0;
  const { opened, onOpened } = useOpened();
  // Said until the drawing has other commands.
  const [said, setSaid] = useState<{ count: number; of: string } | null>(null);
  const of = JSON.stringify(commands);
  // Leads to the first one of those that `which` leaves, and opens `all` or only that one where it is
  // not open.
  const lead = (which: typeof unreadOf, find: typeof placeOf, all: boolean): number => {
    const element = page.current;
    if (!element) return commands.length;
    const { now } = look(element);
    const left = which(commands, now);
    const [first] = left;
    if (!first) return 0;
    const place = find(element, first);
    if (all || !place) onOpened(all ? left.map(({ stepId }) => stepId) : [first.stepId], true);
    if (place) goTo(place, element, showCard.current, first, now);
    else {
      want(first);
      onPlan();
    }
    return left.length;
  };
  const askFirst = () => {
    // Only what was read before this press counts, also where a card shows it whole.
    const left = lead(unreadOf, inPlan, true);
    setSaid(left === 0 ? null : { count: left, of });
    return left === 0;
  };
  const show = () => void lead(outOfSight, placeOf, false);
  return {
    count,
    isRead,
    unread,
    show,
    askFirst,
    asked: said?.of === of ? askedWords(said.count, isTooLow && !isRead) : null,
    opened,
    onOpened,
  };
}
