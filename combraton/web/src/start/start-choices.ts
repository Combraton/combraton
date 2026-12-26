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

/** The answers for one template that stand nowhere else. The goal of the message box is not one. */
export const ownAnswers = ({ typed, safe }: Choice, id: string): Answers[string] =>
  Object.fromEntries(
    Object.entries(typed[id] ?? {}).filter(([blank, text]) => text !== safe[id]?.[blank]),
  );

const holdsAnswers = (choice: Choice) =>
  Object.keys(choice.typed).some((id) =>
    Object.values(ownAnswers(choice, id)).some((text) => text.trim() !== ""),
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

/** The template that is open. One that was chosen for the new goal of another draft is not. */
export const openTemplate = ({ picked }: Choice, oldId: string | null): FromTemplate | null =>
  picked !== null && (oldId === null || picked.oldId === oldId) ? picked.from : null;

/**
 * What changes when the person chooses `from`, for the new goal of the draft `oldId` or for none. The
 * goal in the message box becomes the first answer of a template. The app keeps the words of that
 * box, also over a restart, so nobody can lose them.
 */
export function choosing(
  now: Choice,
  from: StartFrom | null,
  oldId: string | null,
): Partial<Choice> {
  const { drawers, typed, safe } = now;
  if (from === null) return { picked: null };
  if (from.kind !== "template")
    return { picked: null, drawers: { ...drawers, [oldId ?? ""]: from } };
  const { templateId: id, values } = from;
  const next = { picked: { from, oldId }, typed: { ...typed, [id]: values } };
  if (openTemplate(now, oldId)?.templateId === id) return next;
  const own = ownAnswers(now, id);
  const given = Object.entries(values).filter(([blank, text]) => own[blank] !== text);
  return { ...next, safe: { ...safe, [id]: Object.fromEntries(given) } };
}

/** Leaves out what was chosen and typed for a template that is no longer one of these. */
export function withOnly({ picked, typed }: Choice, ids: readonly string[]): Partial<Choice> {
  const left = Object.entries(typed).filter(([id]) => ids.includes(id));
  if (left.length === Object.keys(typed).length) return {};
  const isLeft = picked !== null && ids.includes(picked.from.templateId);
  return { picked: isLeft ? picked : null, typed: Object.fromEntries(left) };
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

// Where the boxes went whose answer was on its way. Any other box may get their old name later.
const moved = new Map<string, string>();

/** The name that a message box has now. An answer that comes late still knows its old one. */
export function boxNow(boxKey: string): string {
  const next = moved.get(boxKey);
  return next === undefined ? boxKey : boxNow(next);
}

/** Takes what was chosen and typed along when a message box gets another name. */
export function moveStart(from: string, to: string): void {
  moved.delete(to);
  const choice = choices.get(from);
  if (!choice) return;
  if (choice.sending) moved.set(from, to);
  choices.delete(from);
  choices.set(to, choice);
  tell();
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
    const key = boxNow(boxKey);
    const now = read(key);
    const changed = next(now);
    if (Object.keys(changed).length === 0) return;
    choices.set(key, { ...now, ...changed });
    tell();
  };
  return [choice, change] as const;
}
