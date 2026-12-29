// What stands in the box of a workflow's chat and is not sent yet, for each piece of work. It outlives
// every look elsewhere, so no words are lost, none are sent twice, and none get into the box of a step.
import type { AgentId } from "@combraton/drawing";
import type { CallError } from "@combraton/drawing/views";
import { useSyncExternalStore } from "react";

import type { Calls } from "../calls.ts";
import { KeptUnsaved } from "../parts/kept-unsaved.ts";
import { asCallError, outcomeUnknown } from "../problems.ts";
import { type AskLine, newestOfPerson } from "./ask-chat.ts";

/** Who shall answer from the next words on. `null` is the usual model, and the usual effort. */
export interface Chosen {
  readonly agent: AgentId;
  readonly model: string | null;
  readonly effort: string | null;
}

/** Words that the person sent, while the chat does not show them yet. */
export interface JustSent {
  readonly text: string;
  /** The key of the person's newest line in the chat before them, or `null` when there was none. */
  readonly after: string | null;
}

/** Words of which nobody knows whether they arrived: the connection was lost before the answer. */
export interface Unsure extends JustSent {
  /** Until it is "read" again, the chat can be from before the loss, and proves nothing. */
  readonly chat: "asBefore" | "old" | "read";
}

interface Rest {
  /** `null` as long as the person has chosen nothing here. */
  readonly chosen: Chosen | null;
  readonly sent: JustSent | null;
  readonly unsure: Unsure | null;
  readonly isSending: boolean;
  /** Why the last words could not be sent. They still stand in the box. */
  readonly problem: CallError | null;
}

const empty: Rest = { chosen: null, sent: null, unsure: null, isSending: false, problem: null };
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

/** Puts words that the person did not type into the box, on a line behind those that stand there. */
export function addToBox(workId: string, more: string): void {
  const now = words.get(workId)?.trimEnd() ?? "";
  if (now === more || now.endsWith(`\n${more}`)) return;
  writeInBox(workId, now === "" ? more : `${now}\n${more}`);
}

// Something may have come in behind the words that arrived, such as an example. Only they go.
function takeOut(workId: string, text: string) {
  const now = (words.get(workId) ?? "").trimStart();
  const more = now.slice(text.length);
  if (now.startsWith(text) && /^(\s|$)/.test(more)) writeInBox(workId, more.trimStart());
}

/** From the next words on this one answers. */
export const chooseAnswerer = (workId: string, chosen: Chosen): void =>
  change(workId, { chosen, problem: null });

/**
 * Sends what stands in the box. `first` is who answers when there is no chat yet, and `after` the key of
 * the person's newest line there. When it fails, the words stay in the box.
 */
export async function sendBox(
  askWorkflow: Calls["askWorkflow"],
  workId: string,
  { first, after }: { readonly first: Chosen | null; readonly after: string | null },
): Promise<void> {
  const text = (words.get(workId) ?? "").trim();
  const { chosen, isSending } = restOf(workId);
  if (text === "" || isSending) return;
  const who = chosen ?? first;
  const by = who && {
    agent: who.agent,
    model: who.model,
    ...(who.effort === null ? {} : { effort: who.effort }),
  };
  change(workId, { isSending: true, problem: null, unsure: null });
  try {
    await askWorkflow({ workId, words: text, by });
    takeOut(workId, text);
    change(workId, { isSending: false, sent: { text, after } });
  } catch (error) {
    const problem = asCallError(error);
    const isUnsure = problem.message === outcomeUnknown().message;
    change(workId, {
      isSending: false,
      ...(isUnsure ? { unsure: { text, after, chat: "asBefore" } } : { problem }),
    });
  }
}

/**
 * Compares what was sent with the chat as it is now. `isOld` is whether it can lack something new. Words
 * that arrived although their answer was lost go out of the box.
 */
export function compareWithChat(
  workId: string,
  { lines, isOld }: { readonly lines: readonly AskLine[]; readonly isOld: boolean },
): void {
  const { sent, unsure } = restOf(workId);
  if (sent !== null && !isOld && newestOfPerson(lines) !== sent.after) {
    change(workId, { sent: null });
  }
  if (unsure === null) return;
  const newer = lines.slice(lines.findIndex(({ key }) => key === unsure.after) + 1);
  if (newer.some((line) => line.who === "person" && line.text.trim() === unsure.text)) {
    takeOut(workId, unsure.text);
    return change(workId, { unsure: null });
  }
  const chat = isOld ? "old" : unsure.chat === "old" ? "read" : unsure.chat;
  if (chat !== unsure.chat) change(workId, { unsure: { ...unsure, chat } });
}

/** The box opens anew. What was lost before that is over, so the chat that comes now is read after it. */
export function reopenBox(workId: string): void {
  const { unsure } = restOf(workId);
  if (unsure !== null) change(workId, { unsure: { ...unsure, chat: "old" } });
}

/** What the box of this work has now. */
export function useBox(workId: string): Rest & { readonly words: string } {
  const rest = () => restOf(workId);
  const typed = () => words.get(workId) ?? "";
  // The third one is for a test that draws without a browser.
  return {
    ...useSyncExternalStore(subscribe, rest, rest),
    words: useSyncExternalStore(subscribe, typed, typed),
  };
}
