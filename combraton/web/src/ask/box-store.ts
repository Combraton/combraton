// What stands in the box of a workflow's chat and is not sent yet, for each piece of work. It outlives
// every look elsewhere, so no words are lost, none are sent twice, and none get into the box of a step.
import type { AgentId } from "@combraton/drawing";
import type { CallError } from "@combraton/drawing/views";
import { useSyncExternalStore } from "react";

import type { Calls } from "../calls.ts";
import { KeptUnsaved } from "../parts/kept-unsaved.ts";
import { asCallError } from "../problems.ts";

/** Who shall answer from the next words on. `null` is the usual model, and the usual effort. */
export interface Chosen {
  readonly agent: AgentId;
  readonly model: string | null;
  readonly effort: string | null;
}

/** Words that the person sent, while the chat does not show them yet. */
export interface JustSent {
  readonly text: string;
  /** How many words of the person the chat showed before. */
  readonly after: number;
}

interface Rest {
  /** `null` as long as the person has chosen nothing here. */
  readonly chosen: Chosen | null;
  readonly sent: JustSent | null;
  readonly isSending: boolean;
  /** Why the last words could not be sent. They still stand in the box. */
  readonly problem: CallError | null;
}

const empty: Rest = { chosen: null, sent: null, isSending: false, problem: null };
const words = new KeptUnsaved<string>();
const rests = new Map<string, Rest>();
const listeners = new Set<() => void>();

const tell = () => listeners.forEach((listener) => listener());

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

const restOf = (workId: string) => rests.get(workId) ?? empty;

function change(workId: string, next: Partial<Rest>) {
  rests.set(workId, { ...restOf(workId), ...next });
  tell();
}

/** Puts words into the box of this work in place of those that stand there. */
export function writeInBox(workId: string, next: string): void {
  if (next === "") words.delete(workId);
  else words.set(workId, next, "in the chat of the whole workflow");
  tell();
}

/** From the next words on this one answers. */
export const chooseAnswerer = (workId: string, chosen: Chosen): void =>
  change(workId, { chosen, problem: null });

/**
 * Sends what stands in the box. `first` is who answers when there is no chat yet, and `after` how many
 * words of the person the chat shows. When it fails, the words stay in the box.
 */
export async function sendBox(
  askWorkflow: Calls["askWorkflow"],
  workId: string,
  { first, after }: { readonly first: Chosen | null; readonly after: number },
): Promise<void> {
  const text = words.get(workId)?.trim() ?? "";
  const { chosen, isSending } = restOf(workId);
  if (text === "" || isSending) return;
  const who = chosen ?? first;
  const by = who && {
    agent: who.agent,
    model: who.model,
    ...(who.effort === null ? {} : { effort: who.effort }),
  };
  change(workId, { isSending: true, problem: null });
  try {
    await askWorkflow({ workId, words: text, by });
    words.delete(workId);
    change(workId, { isSending: false, sent: { text, after } });
  } catch (error) {
    change(workId, { isSending: false, problem: asCallError(error) });
  }
}

/** What the box of this work has now. */
export function useBox(workId: string): Rest & { readonly words: string } {
  const rest = useSyncExternalStore(subscribe, () => restOf(workId));
  return { ...rest, words: useSyncExternalStore(subscribe, () => words.get(workId) ?? "") };
}
