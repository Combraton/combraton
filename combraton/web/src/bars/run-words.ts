// What the strip and the bar say in numbers: who drew it, what it holds, what works, what it took.
import { isChatCard, type Workflow } from "@combraton/drawing";
import type { RunView, WorkView } from "@combraton/drawing/views";

import type { Drawing } from "../edit/drawing-store.ts";
import { agentNames } from "../parts/agent-mark.tsx";
import { counted } from "../receipt/words.ts";
import { duration } from "../step/times.ts";

const isAgent = ({ kind }: Workflow["steps"][number]) => kind === "agent" || kind === "review";

/** What a run of this drawing is made of: "6 agents, 1 check, stops 1 time for you". */
export function countsOf({ steps }: Workflow, doneStepId: string | null): string {
  const ahead = steps.filter((step) => step.id !== doneStepId && !isChatCard(step));
  const agents = ahead.filter(isAgent).length;
  const checks = ahead.filter(({ kind }) => kind === "check").length;
  const stops = ahead.filter(({ kind }) => kind === "question").length;
  return [
    agents === 0 ? "no agent" : counted(agents, "agent"),
    checks === 0 ? "no check" : counted(checks, "check"),
    ...(stops === 0 ? [] : [`stops ${counted(stops, "time")} for you`]),
  ].join(", ");
}

/** Where the drawing came from, and what the checker did with it before the person saw it. */
export function drawnBy({ origin, sentBack, lastChange }: WorkView): string {
  if (origin.kind === "person") return "Drawn by you.";
  if (origin.kind === "chat") return "Made from your chat.";
  if (origin.kind === "template") return `From the template “${origin.name}”.`;
  const who = `Drawn by ${agentNames[origin.agent]}.`;
  // After a change the number is about that change, and no longer about this first drawing.
  if (sentBack === 0 || lastChange !== null) return who;
  return `${who} The checker sent it back ${sentBack === 1 ? "once" : "twice"}.`;
}

const workingIn = ({ steps }: RunView) => steps.filter(({ state }) => state === "working");

/**
 * The first line of the bar during a run. The number of agents only where several begin side by side:
 * everywhere else the run's own sentence says more.
 */
export function firstLine(run: RunView): string {
  if (run.pause !== null) return "Paused";
  const working = workingIn(run);
  const agents = new Set(run.workflow.steps.filter(isAgent).map(({ id }) => id));
  const plain = working.every(({ stepId, round }) => agents.has(stepId) && round === 1);
  if (working.length < 2 || !plain || run.requests.length > 0) return run.now;
  return `${counted(working.length, "agent")} working`;
}

/** Who goes on while something waits for the person, or `null`: the first line does not say it then. */
export function workingWords(run: RunView): string | null {
  const agents = new Set(run.workflow.steps.filter(isAgent).map(({ id }) => id));
  const count = workingIn(run).filter(({ stepId }) => agents.has(stepId)).length;
  if (count === 0 || (run.pause === null && run.requests.length === 0)) return null;
  return `${counted(count, "agent")} working.`;
}

const dollars = (cost: number) =>
  cost > 0 && cost < 0.01 ? "less than $0.01" : `$${cost.toFixed(2)}`;

type Step = RunView["steps"][number];
const isAtWork = ({ state }: Step) => state === "working" || state === "needsYou";

// The time of the steps whose clock is known. A step that was cut off can lack its end, and must not
// go on counting for ever. One that waits to be done again has lost its times.
function timeOf(steps: readonly Step[], now: number): string | null {
  const timed = steps.flatMap((step) => {
    const { startedAt, endedAt } = step;
    if (startedAt === null || (endedAt === null && !isAtWork(step))) return [];
    return Math.max(0, (endedAt === null ? now : Date.parse(endedAt)) - Date.parse(startedAt));
  });
  if (timed.length === 0) return null;
  const isMore = timed.length < steps.length || steps.some(({ round }) => round > 1);
  return `${isMore ? "At least " : ""}${duration(timed.reduce((sum, one) => sum + one, 0))}`;
}

// What the steps cost, all their rounds together. One at work tells it only at its end.
function costOf(steps: readonly Step[]): string | null {
  const costs = steps.flatMap(({ cost }) => cost ?? []);
  if (costs.length === 0) return null;
  const isMore = costs.length < steps.length || steps.some(isAtWork);
  return `${isMore ? "at least " : ""}${dollars(costs.reduce((sum, one) => sum + one, 0))}`;
}

/**
 * How long the agents worked, added up, and what they cost, or `null` before one began. "At least"
 * wherever something is not known: a step tells only the times of its last round.
 */
export function spentWords(run: RunView, now: number): string | null {
  const agents = new Set(run.workflow.steps.filter(isAgent).map(({ id }) => id));
  const begun = run.steps.filter(
    ({ stepId, reused, startedAt, cost, round }) =>
      agents.has(stepId) && !reused && (startedAt !== null || cost !== null || round > 0),
  );
  const [time, cost] = [timeOf(begun, now), costOf(begun)];
  if (time !== null) return `${time} of agent time${cost === null ? "" : `, ${cost}`}`;
  return cost === null ? null : `${cost.replace(/^at/, "At")} for the agents`;
}

/** Whether the last change took one step out of the drawing, and did nothing else to its steps. */
export function removedStep(
  last: { readonly before: Drawing; readonly after: Drawing } | undefined,
): boolean {
  if (!last) return false;
  const left = new Set(last.after.workflow.steps.map(({ id }) => id));
  const gone = last.before.workflow.steps.filter(({ id }) => !left.has(id));
  return gone.length === 1 && left.size === last.before.workflow.steps.length - 1;
}
