// What each card of a drawing says, and which one stands out.
import { type AgentId, asSentence, type Step, type Workflow } from "@combraton/drawing";
import {
  type OpenRequest,
  plainWorkingLines,
  type RunView,
  type StepView,
  type WorkView,
} from "@combraton/drawing/views";

import { agentNames } from "../parts/agent-mark.tsx";
import { type StateLook, stepLook, type Tone } from "../parts/state-word.tsx";
import type { PlainChat } from "../work/plain-chat.ts";
import { takenFrom } from "../work/reading.ts";
import { answersSentence, filled, firstParagraph } from "./words.ts";

/** One card as it is shown: who, a short name and one line in words. */
export interface CardModel {
  readonly step: Step;
  readonly who: string;
  /** `null` for a command and for a question to the person. */
  readonly agent: AgentId | "unknown" | null;
  /** The one line. Empty for a command that has not run: `command` says it then. */
  readonly line: string;
  /** The command that will prove it, while there is no result of it to show. */
  readonly command: string | null;
  /** Where a question can lead. */
  readonly leads: string | null;
  readonly state: StateLook | null;
  /** What went against the step's rules, such as a change by a step that may only read. */
  readonly warning: string | null;
  /** The card that stands out, and why. Only the most urgent kind of a drawing has it. */
  readonly loud: Tone | null;
  /** The run has not come to it yet, so it is drawn quieter. */
  readonly ahead: boolean;
  readonly requests: readonly OpenRequest[];
}

/** What the cards are made from. `run` is `null` before the first run. */
export interface Cards {
  readonly workflow: Workflow;
  readonly run: RunView | null;
  readonly values: WorkView["values"];
  readonly problems: WorkView["problems"];
  readonly plainChat: PlainChat | null;
  readonly startedFromChat: WorkView["startedFromChat"];
}

const rank: Readonly<Partial<Record<Tone, number>>> = { needsYou: 3, failed: 2, working: 1 };

const onlyTheState: readonly string[] = Object.values(plainWorkingLines).flat();

/** Whether the line of a step says nothing that its state does not say already. */
export const saysOnlyTheState = ({ state, line }: StepView): boolean =>
  state === "working" && onlyTheState.includes(line);

// The line of a step that has something of its own to tell. A step that waits says what it will do,
// whatever the server says it waits for, and so does one whose line only repeats that it works.
function toldBy(view: StepView | undefined): string {
  if (!view || view.state === "waiting") return "";
  return saysOnlyTheState(view) ? "" : view.line;
}

function whoOf(step: Step, plainChat: PlainChat | null): Pick<CardModel, "agent" | "who"> {
  if (step.kind === "check") return { agent: null, who: "Proof" };
  if (step.kind === "question") return { agent: null, who: "You" };
  const agent = plainChat?.agent ?? step.agent;
  return { agent, who: agentNames[agent] };
}

/** The line before there is a result: what the step is going to do. */
function planOf(step: Step, { workflow, values }: Cards): Pick<CardModel, "line" | "command"> {
  const fill = (text: string) => filled(text, workflow, values);
  if (step.kind === "check") return { line: "", command: fill(step.command) };
  const text = step.kind === "question" ? step.question : firstParagraph(step.brief);
  return { line: fill(text), command: null };
}

/** The state of a step that has run, in the words a card, its panel and the line of time share. */
export function ranLook(step: Step | undefined, view: StepView, from: string | null): StateLook {
  // An answer taken over from the first path says so, as every step that did not run here does.
  if (step?.kind === "question" && view.state === "done" && from === null)
    return { word: "Answered", tone: "quiet" };
  return stepLook(view, from);
}

// The step that a chat became, in a drawing that has not run: it is done already.
const isYourChat = (step: Step, { run, startedFromChat }: Cards): boolean =>
  run === null && startedFromChat?.stepId === step.id;

// A step that has not started says nothing: its quiet card shows that already.
function stateOf(
  step: Step,
  view: StepView | undefined,
  { problem, of }: { readonly problem: boolean; readonly of: Cards },
): StateLook | null {
  if (problem) return { word: "Needs a fix", tone: "failed" };
  if (isYourChat(step, of)) return { word: "Done in your chat", tone: "quiet" };
  if (!view || view.state === "waiting") {
    const stops = step.kind === "question" && !of.run?.endedAt;
    return stops ? { word: "Stops for you", tone: "needsYou" } : null;
  }
  return ranLook(step, view, of.run && takenFrom(of, of.run, view));
}

// How urgent a card is. A step that stands still in a paused run waits for the person too.
function urgency(card: CardModel, view: StepView | undefined, run: RunView | null): Tone | null {
  if (!view || view.state === "waiting") return null;
  if (run?.pause?.stepId === view.stepId && view.state !== "failed") return "needsYou";
  const tone = card.state?.tone;
  return tone && rank[tone] ? tone : null;
}

// A note of the second path came after the answers of the first one, and may say otherwise.
function resultOf(step: Step, view: StepView | undefined, run: RunView | null): string {
  const told = toldBy(view);
  if (step.kind !== "question" || !view?.reused || !run?.branchedFrom?.note.trim()) return told;
  return `On the first path: ${told} Your note for this path came later and counts more.`;
}

/** The cards of a drawing, in the order it is written. */
export function cardsOf(of: Cards): readonly CardModel[] {
  const { workflow, run, problems, plainChat } = of;
  const cards = workflow.steps.map((step) => {
    const view = run?.steps.find((one) => one.stepId === step.id);
    const broken =
      run === null && problems.some((one) => one.level === "mustFix" && one.stepId === step.id);
    const result = resultOf(step, view, run);
    const card: CardModel = {
      step,
      ...whoOf(step, plainChat),
      ...(result ? { line: result, command: null } : planOf(step, of)),
      leads: step.kind === "question" && !result ? answersSentence(step.answers) : null,
      state: stateOf(step, view, { problem: broken, of }),
      warning: view?.warning ?? null,
      loud: null,
      ahead: view?.state === "waiting",
      requests: run?.requests.filter((request) => request.stepId === step.id) ?? [],
    };
    return { card, urgent: broken ? ("failed" as const) : urgency(card, view, run) };
  });
  const most = Math.max(0, ...cards.map(({ urgent }) => (urgent ? (rank[urgent] ?? 0) : 0)));
  return cards.map(({ card, urgent }) =>
    urgent && rank[urgent] === most ? { ...card, loud: urgent } : card,
  );
}

/** What a screen reader says for a card: everything it shows, and what comes before it. */
export function spokenLabel(card: CardModel, after: readonly string[]): string {
  const { step, who, state, line, command, leads, warning } = card;
  return [
    step.name,
    who,
    state?.word ?? "Not started",
    command === null ? line : `Passes only if ${command} does`,
    leads,
    warning,
    after.length > 0 ? `After ${after.join(" and ")}` : null,
  ]
    .filter((part) => part !== null && part !== "")
    .map(String)
    .reduce((said, part) => `${asSentence(said)} ${part}`)
    .replace(/\.$/, "");
}

/** What to say aloud when cards change their state, or `null` when none did. */
export function changesSentence(
  before: readonly CardModel[],
  after: readonly CardModel[],
): string | null {
  const words = new Map(before.map((card) => [card.step.id, card.state?.word]));
  const changed = after.flatMap((card) => {
    const now = card.state?.word;
    return !words.has(card.step.id) || now === undefined || words.get(card.step.id) === now
      ? []
      : [`${card.step.name}: ${now}.`];
  });
  return changed.length > 0 ? changed.join(" ") : null;
}
