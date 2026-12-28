// Runs that never happened: the runner says what comes next, and chance says how it ends.
import type { Step, Workflow } from "@combraton/drawing";
import type { NumberedRunEvent, RunEvent } from "@combraton/runner";
import { type Move, nextMove, readHistory, type RunHistory } from "@combraton/runner/testing";

import { ended, runRecord, started } from "./examples.ts";

const MOST_MOVES = 60;

/** Gives the same numbers from 0 to 1 for the same seed, so that a run that fails comes again. */
function chanceFrom(seed: number) {
  let now = seed * 7919 + 1;
  return () => (now = (now * 48_271) % 2_147_483_647) / 2_147_483_647;
}

/** The next number of the run, for a test that lets chance decide more. */
export type Chance = ReturnType<typeof chanceFrom>;
type EventOf<Type extends RunEvent["type"]> = Extract<RunEvent, { readonly type: Type }>;
type Why = EventOf<"paused">["why"];

const pause = (stepId: string, why: Why): RunEvent => ({ type: "paused", stepId, why, text: "" });

function agentEvents(step: Step, round: number, chance: Chance): readonly RunEvent[] {
  const how = chance();
  if (how < 0.07) {
    return [ended(step.id, { outcome: "stopped", why: "youStopped" }, round)];
  }
  if (how < 0.15) return [ended(step.id, { outcome: "failed", why: "agentFailed" }, round)];
  if (step.kind !== "review") return [ended(step.id, {}, round)];
  return [ended(step.id, { verdict: chance() < 0.5 ? "sendBack" : "approved" }, round)];
}

function commandEvents(stepId: string, round: number, chance: Chance): readonly RunEvent[] {
  const how = chance();
  const exitCode = how < 0.4 ? 1 : how < 0.5 ? null : 0;
  const end = { type: "checkEnded", stepId, round, command: "", exitCode, output: "" } as const;
  return exitCode === null ? [end, pause(stepId, "youStopped")] : [end];
}

function personEvents(
  { steps }: Workflow,
  events: readonly NumberedRunEvent[],
  chance: Chance,
): readonly RunEvent[] {
  for (const { event } of events.toReversed()) {
    if (event.type === "paused") {
      const { stepId } = event;
      const note = chance() < 0.5 ? "Look again" : "";
      return [{ type: "continued", stepId, redo: chance() < 0.5, note }];
    }
    if (event.type !== "asked") continue;
    const { requestId, stepId } = event;
    const step = steps.find(({ id }) => id === stepId);
    const count = step?.kind === "question" ? step.answers.length : 0;
    const answer =
      chance() < 0.4
        ? ({ kind: "sendBack", note: "Not yet" } as const)
        : ({ kind: "choose", index: Math.floor(chance() * count) } as const);
    return [{ type: "answered", requestId, stepId, answer }];
  }
  throw new Error("The run waits for nothing.");
}

const planEvent = ({ over }: RunHistory, workflow: Workflow, chance: Chance): RunEvent => ({
  type: over ? "wentOn" : "planChanged",
  workflow,
  words: chance() < 0.5 ? "Mind the owl" : "",
  proposedBy: "person",
});

/** Every event of one made up run of this drawing, the same for the same seed. */
export function madeUpRun(
  workflow: Workflow,
  seed: number,
  /** Gives the run another drawing now and then, also after its end. */
  newDrawing?: (now: RunHistory, chance: Chance) => Workflow,
): readonly NumberedRunEvent[] {
  const input = { ...runRecord().plan, folder: "", workflow };
  const chance = chanceFrom(seed);
  const events: NumberedRunEvent[] = [];
  const add = (event: RunEvent) =>
    events.push({ number: events.length + 1, at: "2026-12-24T10:00:00.000Z", event });

  const work = (stepId: string) => {
    const now = readHistory(input, events);
    const step = now.input.workflow.steps.find(({ id }) => id === stepId);
    const history = now.steps.get(stepId);
    if (!step || !history) throw new Error(`The drawing has no step ${stepId}.`);
    // One that cannot even start, as when its agent is signed out.
    if (step.kind !== "question" && chance() < 0.07) return add(pause(stepId, "signedOut"));
    const round = history.rounds + 1;
    add(started(stepId, round));
    if (step.kind === "question") return add({ type: "asked", requestId: `${round}`, stepId });
    const end = step.kind === "check" ? commandEvents(stepId, round, chance) : null;
    return (end ?? agentEvents(step, round, chance)).forEach(add);
  };
  const follow = (move: Move) => {
    if (move.type === "finish") return add({ type: "finished" });
    if (move.type === "end") return add({ type: "ended" });
    if (move.type === "pause") return add(move.event);
    if (move.type === "sendBack") return move.events.forEach(add);
    if (move.type === "wait") {
      const now = readHistory(input, events).input.workflow;
      return personEvents(now, events, chance).forEach(add);
    }
    if (move.type === "work") return move.stepIds.forEach(work);
    if (move.type !== "over") work(move.stepId);
  };
  for (let moves = 0; moves < MOST_MOVES; moves += 1) {
    const now = readHistory(input, events);
    if (newDrawing && events.at(-1)?.event.type !== "ended" && chance() < (now.over ? 0.7 : 0.12)) {
      add(planEvent(now, newDrawing(now, chance), chance));
      continue;
    }
    const move = nextMove(now.input, now);
    if (move.type === "over") break;
    follow(move);
  }
  return events;
}
