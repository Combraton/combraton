// What the page of a copy knows of the work that it was copied from, and which of its steps nobody has
// read or changed since. A step counts as read by the same rule as a command.
import type { WorkView } from "@combraton/drawing/views";
import { createContext, type ReactNode, type RefObject, use, useRef, useState } from "react";

import { keepRead, readSoFar } from "../bars/kept-reading.ts";
import { type Command, isBeingRead, lookAt, unreadOf, withSight } from "../bars/read-commands.ts";
import { useLooks } from "../bars/use-looks.ts";
import { readableAt, sightsOf } from "../bars/use-to-read.ts";
import { useCalls } from "../calls.ts";
import type { CardModel } from "../drawing/cards.ts";
import { useDrawingEdits } from "../edit/use-drawing-edits.ts";
import type { WorkPlace } from "../host.ts";
import { useWork } from "../use-work.ts";
import { oldWords } from "./old-words.ts";

/** What a card and a step say until the step was read or changed. */
export const forOldGoal = "Written for the old goal";

interface Copied {
  /** The work that this one was copied from. `null` in work that is no copy. */
  readonly oldId: string | null;
  /** It as the server saved it, with every key. `null` while nobody knows it. */
  readonly old: WorkView | null;
  /** The old work cannot be shown. */
  readonly isGone: boolean;
  /** What still stands in the draft as it was written for the old goal. */
  readonly words: readonly Command[];
  /** The steps with such words that nobody has read, in the order of the drawing. */
  readonly unread: readonly string[];
  readonly open: (stepId: string) => void;
}

const nothing: readonly Command[] = [];

const CopiedContext = createContext<Copied>({
  oldId: null,
  old: null,
  isGone: false,
  words: nothing,
  unread: [],
  open: () => undefined,
});

/** What this page knows of the work that it is a copy of. */
export const useCopied = (): Copied => use(CopiedContext);

// Where these words stand as text. In a field they are not whole, because a field breaks its lines.
const wordsAt = (page: Element, command: Command) =>
  [...page.querySelectorAll<HTMLElement>(`[data-words="${CSS.escape(command.stepId)}"]`)].find(
    (place) => readableAt(place, command) !== null,
  ) ?? null;

function useUnread(workId: string, words: readonly Command[], page: RefObject<HTMLElement | null>) {
  const calls = useCalls();
  const key = `the steps of ${workId}`;
  const [seen, setSeen] = useState(() => readSoFar(calls, key));
  // Two looks can come before the page is drawn again, and the second goes on from the first.
  const last = useRef({ seen, clock: { time: 0, lookedAt: 0 } });
  const unread = unreadOf(words, seen);
  useLooks(page, unread.length > 0, (element) => {
    const { seen: before, clock } = last.current;
    const found = sightsOf(element, unreadOf(words, before), wordsAt);
    const next = lookAt(clock, found.at);
    const now = withSight(before, found.sight, next.time);
    last.current = { seen: now, clock: next };
    setSeen(now);
    keepRead(calls, key, now);
    return found.isCovered || isBeingRead(now);
  });
  return [...new Set(unread.map(({ stepId }) => stepId))];
}

/** Goes around the drawing of a work and all that stands beside it. */
export function CopiedAround({
  work,
  onPlace,
  children,
}: {
  readonly work: WorkView;
  readonly onPlace: (place: Partial<WorkPlace>) => void;
  readonly children: ReactNode;
}) {
  const page = useRef<HTMLDivElement>(null);
  const { origin } = work;
  const oldId = (origin.kind === "person" && origin.copyOf) || null;
  const { state: old, problem } = useWork(oldId);
  const { drawing } = useDrawingEdits(work);
  const isDraft = work.state === "draft" && work.runs.length === 0;
  const words = old && drawing && isDraft ? oldWords(work, drawing, old) : nothing;
  const unread = useUnread(work.workId, words, page);
  const isGone = old === null && problem !== null;
  const open = (stepId: string) => onPlace({ stepId });
  return (
    <CopiedContext value={{ oldId, old, isGone, words, unread, open }}>
      <div ref={page} className="contents">
        {children}
      </div>
    </CopiedContext>
  );
}

/** Puts the line on the cards that nobody has read or changed since. */
export function useMarkedCards(cards: readonly CardModel[]): readonly CardModel[] {
  const { unread } = useCopied();
  if (unread.length === 0) return cards;
  return cards.map((card) =>
    unread.includes(card.step.id)
      ? {
          ...card,
          warning: forOldGoal,
          // It stands in place of the model. What the step still needs stays.
          ...(card.state === null ? { uses: null, says: "" } : {}),
        }
      : card,
  );
}
