// Two paths of a piece of work: which steps they share, and both drawings as one.
import { rowsOf, type Shape, type Step, type Workflow } from "@combraton/drawing";
import type { PathName, RunView, StepView, WorkView } from "@combraton/drawing/views";

import type { CardModel } from "./cards.ts";

/** Whose card it is: that of one path, or of both where they share the step. */
export type Whose = PathName | "both";

/** What the drawing calls the two paths, and the steps that both have. */
export const drawnPaths: Readonly<Record<Whose, string>> = {
  first: "First path",
  second: "New path",
  both: "Both paths",
};

/** The path that a card is said to be of. A check that both share ran only on the first one. */
export const spokenPath = ({ step }: Pick<CardModel, "step">, whose: Whose): string =>
  drawnPaths[whose === "both" && step.kind === "check" ? "first" : whose];

/**
 * Whether a card is small, because its path stands beside another one. What waits for the person or
 * has failed is always whole.
 */
export function isSmall(card: CardModel, whose: Whose | undefined): boolean {
  if (whose === undefined || whose === "both") return false;
  return card.requests.length === 0 && card.state?.tone !== "failed" && card.loud !== "needsYou";
}

/** The name of a card on a drawing of two paths. A step that both share has one card. */
export const cardKey = (whose: Whose, stepId: string): string =>
  whose === "both" ? stepId : `${whose}:${stepId}`;

/** What the first path was asked, where the two part before any step. No step can be called so. */
export const askedKey = ":asked";

const atWork: readonly StepView["state"][] = ["waiting", "working", "needsYou"];

/** What of a run says which steps it shares with another one. */
interface PathNow {
  readonly startedAt: string;
  readonly workflow: Shape;
  readonly steps: readonly Pick<StepView, "stepId" | "state" | "reused" | "startedAt">[];
}

/**
 * The steps whose results count on both paths. The second path says what it took over. A step is no
 * longer shared once either path has done it, or one before it, again.
 */
export function sharedSteps(first: PathNow, second: PathNow): ReadonlySet<string> {
  const before = new Map(first.steps.map((view) => [view.stepId, view]));
  const taken = new Set(second.steps.filter((view) => view.reused).map(({ stepId }) => stepId));
  const isSame = (id: string) => {
    const view = before.get(id);
    if (!view || !taken.has(id) || atWork.includes(view.state)) return false;
    return view.startedAt === null || view.startedAt <= second.startedAt;
  };
  const shared = new Set<string>();
  const steps = new Map(second.workflow.steps.map((step) => [step.id, step]));
  for (const id of rowsOf(second.workflow).flat()) {
    if (isSame(id) && steps.get(id)?.after.every((one) => shared.has(one))) shared.add(id);
  }
  return shared;
}

/** The drawing of each path. */
export type Drawings = Readonly<Record<PathName, Workflow>>;

/** The drawing of one path with the names that its cards have beside the other path. */
export function keyed(workflow: Workflow, path: PathName, shared: ReadonlySet<string>): Workflow {
  const keyOf = (id: string) => cardKey(shared.has(id) ? "both" : path, id);
  return {
    ...workflow,
    steps: workflow.steps.map((step): Step => ({
      ...step,
      id: keyOf(step.id),
      after: step.after.map(keyOf),
    })),
    loops: workflow.loops.map((loop) => ({
      ...loop,
      from: keyOf(loop.from),
      backTo: keyOf(loop.backTo),
    })),
  };
}

/** Both drawings as one: each shared step once, as the first path has it, then each path's own. */
export function joined(drawings: Drawings, shared: ReadonlySet<string>): Workflow {
  const first = keyed(drawings.first, "first", shared);
  const second = keyed(drawings.second, "second", shared);
  const isOwn = ({ id }: Step) => !shared.has(id);
  const isOwnLoop = ({ from }: Workflow["loops"][number]) => !shared.has(from);
  return {
    ...first,
    steps: [...first.steps, ...second.steps.filter(isOwn)],
    loops: [...first.loops, ...second.loops.filter(isOwnLoop)],
  };
}

/**
 * The drawing on the screen as a template keeps it, and whose it is where the paths have different
 * ones. The drawing of the work still has its blanks. A run has the person's words in their place.
 */
export function templateOf(
  { workflow, runs }: Pick<WorkView, "workflow" | "runs">,
  run: Pick<RunView, "path" | "workflow">,
): { readonly workflow: Workflow; readonly whose: PathName | null } {
  const [first, second] = (["first", "second"] as const).map((path) =>
    runs.find((one) => one.path === path),
  );
  const areSame =
    !first || !second || JSON.stringify(first.workflow) === JSON.stringify(second.workflow);
  const isOther = !areSame && run.path === "second";
  return {
    workflow: isOther ? run.workflow : (workflow ?? run.workflow),
    whose: areSame ? null : run.path,
  };
}
