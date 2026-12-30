// What each card of a drawing says, and which one stands out.
import { type AgentId, asSentence, type Step, type Workflow } from "@combraton/drawing";
import {
  type OpenRequest,
  plainWorkingLines,
  type RunView,
  type StepView,
  type WorkView,
} from "@combraton/drawing/views";

import { mainText } from "../edit/clash-words.ts";
import { writingAt } from "../edit/writing.ts";
import { agentNames } from "../parts/agent-mark.tsx";
import type { StateLook, Tone } from "../parts/state-word.tsx";
import { counted } from "../receipt/words.ts";
import type { PlainChat } from "../work/plain-chat.ts";
import { takenFrom } from "../work/reading.ts";
import { checkedLook, ranLook } from "./looks.ts";
import { answersSentence, filled, firstParagraph } from "./words.ts";

/** One card: who, a short name, and what is to be said of it. */
export interface CardModel {
  readonly step: Step;
  readonly who: string;
  /** `null` for a command and for a question to the person. */
  readonly agent: AgentId | "unknown" | null;
  /** Its result, or what it is going to do. Empty for a command that has not run. */
  readonly line: string;
  /** The one line that is seen: its state, what its agent does now, or its result. */
  readonly says: string;
  /** The model and the effort that it will work with, seen in place of `says` before the first run. */
  readonly uses: string | null;
  /** Its state in one word, where `says` does not tell it. */
  readonly during: string | null;
  /** The command that will prove it, while there is no result of it to show. */
  readonly command: string | null;
  /** Whether that command is seen on the card. While the check waits in a run, `says` stands there. */
  readonly showsCommand: boolean;
  /** Where a question can lead. */
  readonly leads: string | null;
  readonly state: StateLook | null;
  /** What went against the step's rules, such as a change by a step that may only read. */
  readonly warning: string | null;
  /** The card that stands out, and why. Only the most urgent kind of a drawing has it. */
  readonly loud: Tone | null;
  readonly requests: readonly OpenRequest[];
  /** When it began and ended, in this round. */
  readonly times: Pick<StepView, "startedAt" | "endedAt"> | null;
  /** How many files it changed, such as "2 files". `null` when it changed none, or nobody knows. */
  readonly files: string | null;
}

/** What the cards are made from. `run` is `null` before the first run. */
export interface Cards {
  readonly workflow: Workflow;
  readonly run: RunView | null;
  readonly values: WorkView["values"];
  readonly problems: WorkView["problems"];
  /** Missing where no agent can write a step. */
  readonly drawnBy?: WorkView["drawnBy"];
  readonly plainChat: PlainChat | null;
  readonly startedFromChat: WorkView["startedFromChat"];
  /** The steps that two paths share. What a check of one path says does not count for both. */
  readonly shared?: ReadonlySet<string>;
  /** The model and the effort that a step would get now, such as "Opus 5.6, High". */
  readonly usedBy?: (step: Step) => string | null;
}

const rank: Readonly<Partial<Record<Tone, number>>> = { needsYou: 3, failed: 2, working: 1 };

const onlyTheState: readonly string[] = Object.values(plainWorkingLines).flat();

const onlyWorks = ({ state, line }: StepView) => state === "working" && onlyTheState.includes(line);

/** Whether the line of a step says nothing that the word for its state beside it does not say. */
export const saysOnlyTheState = (view: StepView): boolean =>
  onlyWorks(view) || (view.state === "stopped" && view.line === "Stopped.");

// The line of a step that has something of its own to tell. A step that waits says what it will do,
// whatever the server says it waits for, and so does one whose line only repeats that it works. A
// card has no word for "stopped" but this line.
function toldBy(view: StepView | undefined): string {
  if (!view || view.state === "waiting") return "";
  return onlyWorks(view) ? "" : view.line;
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

// The step that a chat became, in a drawing that has not run: it is done already.
const isYourChat = (step: Step, { run, startedFromChat }: Cards): boolean =>
  run === null && startedFromChat?.stepId === step.id;

const missing: Readonly<Record<Step["kind"], string>> = {
  agent: "Does not say what to do",
  review: "Does not say what to do",
  check: "Has no command",
  question: "Does not say what it asks",
};

// What keeps a step of a draft from running, or who writes it now. Nothing of it is a failure: the
// person has a drawing to finish.
function beforeRun(step: Step, { run, problems, drawnBy }: Cards): StateLook | null {
  if (run !== null) return null;
  const writing = drawnBy === undefined ? null : writingAt({ drawnBy }, step)?.state;
  if (writing === "writing") return { word: "Being written", tone: "working" };
  if (writing === "twice") return { word: "Say which words stay", tone: "needsYou" };
  const broken = problems.filter((one) => one.level === "mustFix" && one.stepId === step.id);
  if (broken.length === 0) return null;
  const isUnsaid = broken.some(({ rule }) => rule === 1) && mainText(step).trim() === "";
  return { word: isUnsaid ? missing[step.kind] : "Needs a fix", tone: "needsYou" };
}

// A step that has not started says nothing: its quiet card shows that already.
function stateOf(step: Step, view: StepView | undefined, of: Cards): StateLook | null {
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

/** Whether it is an answer of the first path, and the person has written a note after it that may say otherwise. */
export const isOlderAnswer = (
  step: Step,
  view: StepView | undefined,
  run: RunView | null,
): boolean =>
  step.kind === "question" && view?.reused === true && Boolean(run?.branchedFrom?.note.trim());

function resultOf(step: Step, view: StepView | undefined, run: RunView | null): string {
  const told = toldBy(view);
  return isOlderAnswer(step, view, run) ? `On the first path: ${told}` : told;
}

const asks: Readonly<Record<OpenRequest["kind"], string>> = {
  question: "Asks you a question",
  permission: "Asks to run a command",
  agentQuestion: "Asks you something",
};

// What a step says that has not started: for which steps it waits, once the run is under way.
function notStarted(step: Step, { workflow, run }: Cards): string {
  if (run === null) return "Not started";
  if (run.endedAt) return "Did not run";
  const isDone = (id: string) => run.steps.some((one) => one.stepId === id && one.state === "done");
  const names = workflow.steps
    .filter(({ id }) => step.after.includes(id) && !isDone(id))
    .map(({ name }) => `“${name}”`);
  if (names.length === 0) return "Not started";
  return `Waits for ${names.length > 2 ? `${names.length} steps` : names.join(" and ")}`;
}

/** The line that is seen, and the word of the state where that line does not tell it. */
type Said = Pick<CardModel, "says" | "during">;

// Every state is told in words. A colour never says it alone.
function saidOf(step: Step, state: StateLook | null, result: string, of: Cards): Said {
  const only = (says: string): Said => ({ says, during: null });
  if (state === null) return only(notStarted(step, of));
  const { word, tone } = state;
  // The result of an older run is not what counts on the card of this one.
  if (result === "" || word.startsWith("Taken over from")) return only(word);
  const tells = result.toLowerCase().startsWith(word.toLowerCase());
  if (tells || (tone === "proved" && /passed/i.test(result))) return only(result);
  // A check has no line with its agent, where the word could stand.
  const isQuiet = ["quiet", "stopped", "working"].includes(tone) && step.kind !== "check";
  return isQuiet ? { says: result, during: word } : only(`${asSentence(word)} ${result}`);
}

// A step that was cut off can lack its end. Its clock must not go on for ever.
const hasTimes = ({ startedAt, endedAt, reused, state }: StepView): boolean =>
  startedAt !== null &&
  !reused &&
  (endedAt !== null || state === "working" || state === "needsYou");

const filesOf = (count: number | undefined) => (count ? counted(count, "file") : null);

/** The cards of a drawing, in the order it is written. */
export function cardsOf(of: Cards): readonly CardModel[] {
  const { workflow, run, plainChat } = of;
  const cards = workflow.steps.map((step) => {
    const view = run?.steps.find((one) => one.stepId === step.id);
    const draft = beforeRun(step, of);
    const result = resultOf(step, view, run);
    // What a check said of its work stands in place of its result, which its panel shows.
    const checked = run && view && !of.shared?.has(step.id) ? checkedLook(step, view, run) : null;
    const state = checked ?? draft ?? stateOf(step, view, of);
    // It says in the form of now that the step works. A screen reader hears only that it does.
    const doing = state?.tone === "working" ? view?.doing : undefined;
    const requests = run?.requests.filter((request) => request.stepId === step.id) ?? [];
    const [asking] = requests;
    const card: CardModel = {
      step,
      ...whoOf(step, plainChat),
      ...(result ? { line: result, command: null } : planOf(step, of)),
      showsCommand: step.kind === "check" && !result && (run === null || state !== null),
      leads: step.kind === "question" && !result ? answersSentence(step.answers) : null,
      ...(asking
        ? { says: asks[asking.kind], during: null }
        : doing !== undefined
          ? { says: doing, during: null }
          : saidOf(step, state, checked ? "" : result, of)),
      uses:
        run === null && plainChat === null && state === null ? (of.usedBy?.(step) ?? null) : null,
      state,
      warning:
        view?.warning ??
        (isOlderAnswer(step, view, run)
          ? "Your note for this path came later and counts more."
          : null),
      loud: null,
      requests,
      times: view && hasTimes(view) ? view : null,
      files: filesOf(plainChat?.files ?? view?.changedFiles),
    };
    return { card, urgent: draft?.tone ?? urgency(card, view, run) };
  });
  const most = Math.max(0, ...cards.map(({ urgent }) => (urgent ? (rank[urgent] ?? 0) : 0)));
  return cards.map(({ card, urgent }) =>
    urgent && rank[urgent] === most ? { ...card, loud: urgent } : card,
  );
}

/** Whether the agent of a step may change nothing. Its card says so until the step begins. */
export const onlyReads = ({ step }: Pick<CardModel, "step">): boolean =>
  "files" in step && step.files === "reads";

/** What proves a check, in words. The panel of a step says it too. */
export const commandSentence = (command: string): string =>
  command.trim() === "" ? "It has no command yet" : `Passes only if ${command} does`;

/** What a screen reader says for a card: everything it shows, and what comes before it. */
export function spokenLabel(card: CardModel, after: readonly string[]): string {
  const { step, who, state, says, uses, line, command, leads, warning, files } = card;
  return [
    step.name,
    who,
    // Without a state the line says that it has not started, or never will.
    state?.word ?? says,
    uses,
    onlyReads(card) ? "It only reads" : null,
    command === null ? line : commandSentence(command),
    files && `It changed ${files}`,
    leads,
    warning,
    // Not twice, where the line names them already.
    after.every((name) => says.includes(`“${name}”`)) ? null : `After ${after.join(" and ")}`,
  ]
    .filter((part) => part !== null && part !== "")
    .map(String)
    .reduce((said, part) => `${asSentence(said)} ${part}`)
    .replace(/\.$/, "");
}

/** A card on a page that lost its connection at this time: what was at work may have ended since. */
export function seenAt(card: CardModel, lost: string | null): CardModel {
  if (lost === null || card.state?.tone !== "working") return card;
  const says = `Last seen at work, ${lost}`;
  return { ...card, state: { ...card.state, word: says }, loud: null, says, during: null };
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
