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

/**
 * How long the agents worked, added up, and what they cost. "At least" wherever something is not
 * known: a step tells the times of its last round only, and not every agent tells its cost.
 */
export function spentWords(run: RunView, now: number): string | null {
  const agents = new Set(run.workflow.steps.filter(isAgent).map(({ id }) => id));
  const begun = run.steps.filter(
    ({ stepId, reused, startedAt }) => agents.has(stepId) && !reused && startedAt !== null,
  );
  const isAtWork = ({ state }: RunView["steps"][number]) =>
    state === "working" || state === "needsYou";
  // A step that was cut off can lack its end. It must not go on counting for ever.
  const timed = begun.filter((step) => step.endedAt !== null || isAtWork(step));
  if (timed.length === 0) return null;
  const milliseconds = timed.reduce((sum, { startedAt, endedAt }) => {
    const end = endedAt === null ? now : Date.parse(endedAt);
    return sum + Math.max(0, end - Date.parse(startedAt ?? ""));
  }, 0);
  const isMore = timed.length < begun.length || begun.some(({ round }) => round > 1);
  const time = `${isMore ? "At least " : ""}${duration(milliseconds)} of agent time`;
  const costs = begun.flatMap(({ cost }) => cost ?? []);
  if (costs.length === 0) return time;
  const cost = dollars(costs.reduce((sum, one) => sum + one, 0));
  return `${time}, ${costs.length < begun.length ? "at least " : ""}${cost}`;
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
