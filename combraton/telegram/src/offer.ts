// The answers of a question in a message: what stands below the question, and the label of each button.
import { givesUp, offeredWords, showCommand } from "@combraton/drawing";
import type { OpenRequest } from "@combraton/drawing/views";

import { clip, longestText } from "./message.ts";

/** A question of the drawing, or one of an agent. */
export type AnyQuestion = Extract<OpenRequest, { readonly kind: "question" | "agentQuestion" }>;

interface Offered {
  /** The words of the answer, for a button and for what the message says once it was chosen. */
  readonly words: string;
  /** What stands behind them, such as that this answer ends the work. */
  readonly more: string;
  readonly about: string;
}

const answersOf = (request: AnyQuestion): readonly Offered[] => {
  if (request.kind === "question") {
    return request.answers.map((answer) => {
      const more = givesUp(request.answers, answer) ? " (ends the work)" : "";
      return { words: answer.say, more, about: "" };
    });
  }
  return (request.answers ?? []).map(({ say, about = "" }) => {
    const { words, isSuggested } = offeredWords(say);
    return { words, more: isSuggested ? " (suggested)" : "", about: showCommand(about).trim() };
  });
};

const longestLabel = 40;
const tooLong = "The answers are too long for a message. Pick one in the app.";

/** What words in reply to the message are, or `null` when only the buttons work. */
export function wordsMean(request: AnyQuestion): "note" | "answer" | null {
  if (request.kind === "question" && request.canSendBack) return "note";
  return request.canSay === true ? "answer" : null;
}

const replies = {
  note: "Or reply to this message, and your words go back with it as a note.",
  answer: "Or reply to this message with your own answer.",
};

/**
 * There are no buttons when not every answer fits, because nobody may pick a number whose words they
 * cannot read.
 */
export function offer(request: AnyQuestion): {
  readonly end: string;
  readonly buttons: readonly { readonly label: string; readonly words: string }[];
} {
  const answers = answersOf(request);
  const means = wordsMean(request);
  const reply = means === null ? "" : `\n\n${replies[means]}`;
  const labels = answers.map(({ words, more }) => `${words}${more}`);
  // A phone cuts a long label without a word, so long answers stand in the text, with a number.
  const isShort = labels.every((label) => label.length <= longestLabel);
  const list = answers.map(({ words, more, about }, index) => {
    const line = `${index + 1}. ${clip(words, 300)}${more}`;
    return about === "" ? line : `${line}: ${about}`;
  });
  const buttons = answers.map(({ words }, index) => ({
    label: isShort ? (labels[index] ?? words) : String(index + 1),
    words,
  }));
  if (isShort && answers.every(({ about }) => about === "")) return { end: reply, buttons };
  const listed = list.join("\n");
  return listed.length > longestText / 2
    ? { end: `\n\n${tooLong}${reply}`, buttons: [] }
    : { end: `\n\n${listed}${reply}`, buttons };
}
