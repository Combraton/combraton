// What stands in the box of a workflow's chat and is not sent yet, for each piece of work. It outlives
// every look elsewhere, so no words are lost, none are sent twice, and none get into the box of a step.
import type { AgentId } from "@combraton/drawing";
import type { CallError } from "@combraton/drawing/views";
import { useSyncExternalStore } from "react";

import type { Calls } from "../calls.ts";
import { KeptUnsaved } from "../parts/kept-unsaved.ts";
import { asCallError, outcomeUnknown } from "../problems.ts";
import { type AskChat, isEmptyChat, isInChat } from "./ask-chat.ts";
import { newQuestionId } from "./question-id.ts";

/** Who shall answer from the next words on. `null` is the usual model, and the usual effort. */
export interface Chosen {
  readonly agent: AgentId;
  readonly model: string | null;
  readonly effort: string | null;
}

/** Words that went out. The chat shows them with this id once they are there. */
interface WentOut {
  readonly questionId: string;
  readonly text: string;
  /** The key of the person's newest line in the chat before them, or `null` when there was none. */
  readonly after: string | null;
}

interface Rest {
  /** `null` as long as the person has chosen nothing here. */
  readonly chosen: Chosen | null;
  /** The server has taken them, and the chat does not show them yet. */
  readonly sent: WentOut | null;
  /**
   * The last words that did not surely arrive: after a lost connection (`isUnsure`), or after a failure
   * that can also have come behind the writing. They keep their id when they go again, so the server has
   * them from the first try that arrived. `agents` are those who should answer, one for each try.
   */
  readonly tried:
    | (WentOut & { readonly isUnsure: boolean; readonly agents: readonly AgentId[] })
    | null;
  readonly isSending: boolean;
  /** Why the last words could not be sent. They still stand in the box. */
  readonly problem: CallError | null;
}

const empty: Rest = {
  chosen: null,
  sent: null,
  tried: null,
  isSending: false,
  problem: null,
};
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

/**
 * Puts words into the box of this work in place of those that stand there. Whoever empties it is done with
 * the words that did not arrive: the same ones are a new question then.
 */
export function writeInBox(workId: string, next: string): void {
  if (next === "") words.delete(workId);
  else words.set(workId, next, "in the chat of the whole workflow");
  if (next.trim() === "" && restOf(workId).tried !== null) {
    change(workId, { tried: null, problem: null });
  } else tell();
}

/** Puts words that the person did not type into the box, on a line behind those that stand there. */
export function addToBox(workId: string, more: string): void {
  const now = words.get(workId)?.trimEnd() ?? "";
  const same = more.trimEnd();
  if (now === same || now.endsWith(`\n${same}`)) return;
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
 * the person's newest line there. `agent` is who answers in either case. When it fails, the words stay in
 * the box, and the same words go again with the same id, so that the server writes them only once.
 */
export async function sendBox(
  askWorkflow: Calls["askWorkflow"],
  workId: string,
  {
    first,
    after,
    agent = null,
  }: {
    readonly first: Chosen | null;
    readonly after: string | null;
    readonly agent?: AgentId | null;
  },
): Promise<void> {
  const text = (words.get(workId) ?? "").trim();
  const { chosen, tried, isSending } = restOf(workId);
  if (text === "" || isSending) return;
  const who = chosen ?? first;
  const by = who && {
    agent: who.agent,
    model: who.model,
    ...(who.effort === null ? {} : { effort: who.effort }),
  };
  const before = tried?.text === text ? tried : null;
  const questionId = before?.questionId ?? newQuestionId();
  const agents = [...(before?.agents ?? []), ...(agent === null ? [] : [agent])];
  const out: WentOut = { questionId, text, after };
  change(workId, { isSending: true, problem: null, tried: null });
  try {
    await askWorkflow({ workId, words: text, by, questionId });
    takeOut(workId, text);
    change(workId, { isSending: false, sent: out });
  } catch (error) {
    // Whoever emptied the box meanwhile is done with these words.
    if ((words.get(workId) ?? "").trim() === "") return change(workId, { isSending: false });
    const problem = asCallError(error);
    const isUnsure = problem.message === outcomeUnknown().message;
    change(workId, {
      isSending: false,
      tried: { ...out, isUnsure, agents },
      problem: isUnsure ? null : problem,
    });
  }
}

/**
 * Compares what went out with the chat as it is now. Words that arrived although their call failed go out
 * of the box. Those of a chat that was deleted are not on their way any more.
 */
export function compareWithChat(workId: string, chat: AskChat | null): void {
  const { sent, tried } = restOf(workId);
  const isThere = ({ questionId }: WentOut) => isInChat(chat?.lines ?? [], questionId);
  if (sent !== null && (isThere(sent) || (sent.after !== null && isEmptyChat(chat)))) {
    change(workId, { sent: null });
  }
  if (tried !== null && isThere(tried)) {
    takeOut(workId, tried.text);
    change(workId, { tried: null, problem: null });
  }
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
