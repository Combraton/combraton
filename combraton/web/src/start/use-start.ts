import type { CallError, StartFrom } from "@combraton/drawing/views";

import type { Calls } from "../calls.ts";
import type { OldDraft, ReadyAgent } from "../host.ts";
import { useWarnBeforeClose } from "../parts/warn-before-close.ts";
import { asCallError } from "../problems.ts";
import { useStateFor } from "../use-state-for.ts";
import { type Goal, whyAgentCannot, whyNotDraw } from "./why-not-draw.ts";

/** What stands between the message box and a new piece of work. */
export interface Start {
  /** Who draws, or what is there already. `null` while no agent is ready and nothing is chosen. */
  readonly from: StartFrom | null;
  /** `null` leaves a template also where no agent is ready. */
  readonly setFrom: (from: StartFrom | null) => void;
  /** What "Draw it for me" goes back to: the agent and model chosen last. */
  readonly byAgent: StartFrom | null;
  /** Why Send is off: the chosen agent or model is not there any more. `null` while nothing is wrong with it. */
  readonly sendOff: string | null;
  /** What was last typed into the blanks of a template, so that a look elsewhere loses nothing. */
  readonly typedFor: (templateId: string) => Readonly<Record<string, string>>;
  /** The goal was sent and the server has not answered yet. */
  readonly sending: boolean;
  readonly problem: CallError | null;
  /** Sends the goal. Gives the new work, or `null` when it failed and `problem` says why. */
  readonly draw: (goal: Goal) => Promise<string | null>;
}

/** The answers for each template. */
type Answers = Readonly<Record<string, Readonly<Record<string, string>>>>;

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

// What changes with `next`. When a template is chosen, the goal in the message box becomes its first
// answer. The app keeps the words of that box, also over a restart.
function withAnswers({ typed, safe }: Choice, from: StartFrom | null, next: StartFrom | null) {
  if (next?.kind !== "template") return {};
  const { templateId: id, values } = next;
  const all = { typed: { ...typed, [id]: values } };
  if (from?.kind === "template" && from.templateId === id) return all;
  const given = Object.entries(values).filter(([blank, text]) => typed[id]?.[blank] !== text);
  return { ...all, safe: { ...safe, [id]: { ...safe[id], ...Object.fromEntries(given) } } };
}

const inPlaceOf = (old: OldDraft | null) =>
  old === null ? {} : { replaces: { workId: old.workId, seen: old.seen } };

interface Box {
  /** Names the message box, because the app keeps one component for many chats. */
  readonly boxKey: string;
  readonly createWork: Calls["createWork"];
  readonly agents: readonly ReadyAgent[];
  readonly projectId: string | null;
  /** The chat the person is in, so that the agent that draws knows what was said there. */
  readonly chatId: string | null;
  /** The draft whose place the new work takes. Its agent and model are chosen at first. */
  readonly replaces?: OldDraft | null;
}

/** Keeps the choice above one message box, and starts the work when the person presses Send. */
export function useStart({
  boxKey,
  createWork,
  agents,
  projectId,
  chatId,
  replaces = null,
}: Box): Start {
  const [choice, change, every] = useStateFor(boxKey, nothingChosen);
  const { chosen, drawer, typed, safe, sending, problem } = choice;
  useWarnBeforeClose(every.some(holdsAnswers), "Your answers for a template above the message box");
  const agent = agents[0]?.agent;
  const usual = replaces?.from ?? null;
  const byAgent =
    drawer ?? usual ?? (agent ? { kind: "agent" as const, agent, model: null } : null);
  const from = chosen ?? byAgent;
  const off = whyAgentCannot(from, agents);
  const draw = async (goal: Goal) => {
    if (projectId === null || sending) return null;
    const notSent = off ?? whyNotDraw({ ...goal, from });
    if (notSent !== null || from === null) {
      change({ problem: notSent });
      return null;
    }
    change({ sending: true, problem: null });
    try {
      const asked = { projectId, goal: goal.goal, from, chatId, ...inPlaceOf(replaces) };
      const { workId } = await createWork(asked);
      const made = from.kind === "template" ? { [from.templateId]: from.values } : {};
      change({ sending: false, safe: { ...safe, ...made } });
      return workId;
    } catch (error) {
      change({ sending: false, problem: asCallError(error) });
      return null;
    }
  };
  const setFrom = (next: StartFrom | null) =>
    change({
      chosen: next,
      drawer: next?.kind === "agent" ? next : drawer,
      ...withAnswers(choice, from, next),
    });
  const typedFor = (templateId: string) => typed[templateId] ?? {};
  const sendOff = off === null ? null : `${off.message} ${off.nextAction}`;
  return { from, setFrom, byAgent, sendOff, typedFor, sending, problem, draw };
}
