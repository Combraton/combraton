// A message that the app would refuse. Nothing of it is cut without a word: the person makes it shorter.
import type { AgentStep, ReviewStep } from "@combraton/drawing";
import { PROVIDER_SEND_TURN_MAX_INPUT_CHARS } from "@combraton-base/contracts";
import { expandAssistantCitationsForProvider } from "@combraton-base/shared/assistantCitations";
import * as Effect from "effect/Effect";

import { RunnerError } from "./errors.ts";
import { newTexts } from "./new-texts.ts";
import type { RunInput } from "./runs.ts";

interface Told {
  readonly input: RunInput;
  readonly step: AgentStep | ReviewStep;
  /** Whether the step has begun in this run. Then nobody can change its text there any more. */
  readonly begun: boolean;
}

// The app writes the quotes from a chat out before it counts. To count otherwise would let one pass here
// that it then refuses.
const lettersOf = (text: string) => expandAssistantCitationsForProvider(text).length;

const written = (letters: number) => letters.toLocaleString("en-US");

const SHORTER_HERE =
  "Ask for a shorter one in the chat of this workflow, press Apply, and then Continue.";
const SHORTER_IN_A_COPY =
  "It stays as it is in this run. End the run, choose “Copy with a new goal”, and shorten it there.";

// A step that was sent back fitted before, and a new path is not told what sent it back. The runner does
// not know whether the work has its second path already, where that button is not there.
const AS_AT_FIRST =
  "Press “Redo this step” in its panel. That begins a second path, where it is told only what it was told at first. If this work has two paths already:";
const BOTH_IN_A_COPY =
  "End the run, choose “Copy with a new goal”, and shorten the goal or the text of the step there.";
const AGAIN = "End the run and start the work again.";

/** What helps, and where. `over` is how many letters are too many. */
function wayOut({ input, step, begun }: Told, over: number): string {
  const now = newTexts(input, step.id);
  const text = lettersOf(now.brief === undefined ? step.brief : (now.brief ?? ""));
  const goal = lettersOf(now.goal === undefined ? input.goal : (now.goal ?? ""));
  const isNotEnough = text + goal <= over;
  if (begun) return `${AS_AT_FIRST} ${isNotEnough ? AGAIN : BOTH_IN_A_COPY}`;
  if (isNotEnough) {
    return `A shorter text of the step and a shorter goal are not enough for that. ${AGAIN}`;
  }
  const longest = "The longest part that you can shorten is";
  if (text > over) {
    const which =
      text >= goal
        ? `${longest} its own text, with ${written(text)} letters.`
        : `Its own text has ${written(text)} letters.`;
    return `${which} ${SHORTER_HERE}`;
  }
  const [name, letters] = text >= goal ? ["its own text", text] : ["the goal", goal];
  return `${longest} ${name}, with ${written(letters)} letters. ${SHORTER_IN_A_COPY}`;
}

/** What the person reads when the app would not take this message, or `null` when it does. */
export function whyTooLong(told: Told, message: string): string | null {
  const letters = lettersOf(message);
  const over = letters - PROVIDER_SEND_TURN_MAX_INPUT_CHARS;
  if (over <= 0) return null;
  const most = written(PROVIDER_SEND_TURN_MAX_INPUT_CHARS);
  const what = `“${told.step.name}” did not start. What it would be told has ${written(letters)} letters, and at most ${most} fit.`;
  return `${what} ${wayOut(told, over)}`;
}

/**
 * Fails before a second agent starts for one that crashed, when the app would not take its message. The
 * step has begun, so this is a pause like that of any agent that failed: Continue takes the old chat, and
 * a new round or a new path has a shorter message. `hasWords` says that the person wrote to the first one.
 */
export function refuseAfterCrash(
  { name }: Pick<Told["step"], "name">,
  message: string,
  hasWords: boolean,
): Effect.Effect<void, RunnerError> {
  const letters = lettersOf(message);
  if (letters <= PROVIDER_SEND_TURN_MAX_INPUT_CHARS) return Effect.void;
  const fits = `${written(letters)} letters, and at most ${written(PROVIDER_SEND_TURN_MAX_INPUT_CHARS)} fit.`;
  const what = hasWords
    ? `With what you wrote in its chat, a new agent would be told ${fits}`
    : `A new agent would be told ${fits}`;
  const lost = hasWords ? " The later steps are not told what you wrote there." : "";
  const text = `“${name}” broke off and did not go on. ${what} Continue goes on in its old chat, if that works.${lost}`;
  return Effect.fail(new RunnerError({ why: "agentFailed", message: text }));
}

/** Fails before an agent starts with a message that the app would not take. */
export function refuseTooLong(told: Told, message: string): Effect.Effect<void, RunnerError> {
  const why = whyTooLong(told, message);
  return why === null
    ? Effect.void
    : Effect.fail(new RunnerError({ why: "agentFailed", message: why, isTooLong: true }));
}
