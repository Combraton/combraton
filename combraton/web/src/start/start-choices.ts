// What is chosen and typed above each message box. It outlives the screen, so that a look at another
// page loses no answer.
import type { CallError, StartFrom } from "@combraton/drawing/views";
import { useSyncExternalStore } from "react";

import { warnBeforeClose } from "../parts/warn-before-close.ts";

/** The answers for each template. */
type Answers = Readonly<Record<string, Readonly<Record<string, string>>>>;

type FromTemplate = Extract<StartFrom, { readonly kind: "template" }>;

/** All that is kept for one message box. */
export interface Choice {
  /** The template that is open, and the old draft whose new goal it was chosen for. */
  readonly picked: { readonly from: FromTemplate; readonly oldId: string | null } | null;
  /** The agent and model chosen last, for the new goal of each old draft, and under "" for none. */
  readonly drawers: Readonly<Record<string, StartFrom>>;
  readonly typed: Answers;
  /** Those that nobody can lose: they came from the message box, or their drawing is made. */
  readonly safe: Answers;
  readonly sending: boolean;
  readonly problem: CallError | null;
}

const nothingChosen: Choice = {
  picked: null,
  drawers: {},
  typed: {},
  safe: {},
  sending: false,
  problem: null,
};

const holdsAnswers = ({ typed, safe }: Choice) =>
  Object.entries(typed).some(([id, values]) =>
    Object.entries(values).some(
      ([blank, text]) => text.trim() !== "" && text !== safe[id]?.[blank],
    ),
  );

const choices = new Map<string, Choice>();
const watchers = new Set<() => void>();
const subscribe = (watcher: () => void) => {
  watchers.add(watcher);
  return () => void watchers.delete(watcher);
};

let letGo: (() => void) | null = null;

function tell() {
  const holds = [...choices.values()].some(holdsAnswers);
  if (holds) letGo ??= warnBeforeClose("Your answers for a template above the message box");
  else {
    letGo?.();
    letGo = null;
  }
  for (const watcher of watchers) watcher();
}

const read = (boxKey: string) => choices.get(boxKey) ?? nothingChosen;

/**
 * What changes when the person chooses `from`, for the new goal of the draft `oldId` or for none. The
 * goal in the message box becomes the first answer of a template. The app keeps the words of that
 * box, also over a restart, so nobody can lose them.
 */
export function choosing(
  { picked, drawers, typed, safe }: Choice,
  from: StartFrom | null,
  oldId: string | null,
): Partial<Choice> {
  if (from === null) return { picked: null };
  if (from.kind !== "template")
    return { picked: null, drawers: { ...drawers, [oldId ?? ""]: from } };
  const { templateId: id, values } = from;
  const next = { picked: { from, oldId }, typed: { ...typed, [id]: values } };
  if (picked?.from.templateId === id) return next;
  const given = Object.entries(values).filter(([blank, text]) => typed[id]?.[blank] !== text);
  return { ...next, safe: { ...safe, [id]: { ...safe[id], ...Object.fromEntries(given) } } };
}

/** The box after a work was made of what stood there at Send. Only what was typed since then stays. */
export function afterMaking(now: Choice, sent: Choice): Choice {
  const since = Object.entries(now.typed).filter(([id, values]) => values !== sent.typed[id]);
  const typed = Object.fromEntries(since);
  const safe = Object.fromEntries(
    since.map(([id]) => [id, { ...now.safe[id], ...sent.typed[id] }] as const),
  );
  const picked = now.picked && now.picked.from.templateId in typed ? now.picked : null;
  return { ...now, picked, typed, safe, sending: false };
}

/** Forgets what was chosen and typed above the message box of a chat that is gone. */
export function forgetStart(boxKey: string): void {
  if (choices.delete(boxKey)) tell();
}

/**
 * What is kept for one message box, and the way to change it. `change` belongs to that box, so an
 * answer of the server that comes late never lands at another one.
 */
export function useChoice(boxKey: string) {
  const choice = useSyncExternalStore(
    subscribe,
    () => read(boxKey),
    () => nothingChosen,
  );
  const change = (next: (now: Choice) => Partial<Choice>) => {
    const now = read(boxKey);
    choices.set(boxKey, { ...now, ...next(now) });
    tell();
  };
  return [choice, change] as const;
}
