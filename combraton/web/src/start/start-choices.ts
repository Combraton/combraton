// What is chosen and typed above each message box. It outlives the screen, so that a look at another
// page loses no answer.
import type { CallError, StartFrom } from "@combraton/drawing/views";
import { useSyncExternalStore } from "react";

import { warnBeforeClose } from "../parts/warn-before-close.ts";

/** The answers for each template. */
export type Answers = Readonly<Record<string, Readonly<Record<string, string>>>>;

interface Choice {
  readonly chosen: StartFrom | null;
  readonly drawer: StartFrom | null;
  readonly typed: Answers;
  /** Those that nobody can lose: they came from the message box, or their drawing is made. */
  readonly safe: Answers;
  readonly sending: boolean;
  readonly problem: CallError | null;
}

const nothingChosen: Choice = {
  chosen: null,
  drawer: null,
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

const place = "Your answers for a template above the message box";
let letGo: (() => void) | null = null;

function warn() {
  const holds = [...choices.values()].some(holdsAnswers);
  if (holds) letGo ??= warnBeforeClose(place);
  if (holds || letGo === null) return;
  letGo();
  letGo = null;
}

const read = (boxKey: string) => choices.get(boxKey) ?? nothingChosen;

// Once a work is made from a template, the box begins anew. What was typed since Send stays.
function afterMaking(now: Choice, made: StartFrom): Choice {
  const done = { ...now, sending: false };
  if (made.kind !== "template") return done;
  const { templateId: id, values } = made;
  if (now.chosen !== made) return { ...done, safe: { ...now.safe, [id]: values } };
  const { [id]: _typed, ...typed } = now.typed;
  const { [id]: _safe, ...safe } = now.safe;
  return { ...done, chosen: null, typed, safe };
}

function put(boxKey: string, choice: Choice) {
  choices.set(boxKey, choice);
  warn();
  for (const watcher of watchers) watcher();
}

/**
 * The choice of one message box, `change` for a part of it, and `finish` when a work was made from it.
 * Both belong to that box, so an answer of the server that comes late never lands at another one.
 */
export function useChoice(boxKey: string) {
  const choice = useSyncExternalStore(
    subscribe,
    () => read(boxKey),
    () => nothingChosen,
  );
  const change = (next: Partial<Choice>) => put(boxKey, { ...read(boxKey), ...next });
  const finish = (made: StartFrom) => put(boxKey, afterMaking(read(boxKey), made));
  return [choice, change, finish] as const;
}
