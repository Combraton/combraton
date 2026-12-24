// The rules about arrows, loops and what may run at the same time.
import {
  checkAgain,
  lastChangeAfter,
  removeArrow,
  removeLoop,
  reviewAfter,
  setLimit,
  waitFor,
} from "../mend.ts";
import { isWriter, stepsBefore } from "../order.ts";
import { asSentence, called, quoted } from "../words.ts";
import type { Step } from "../workflow.ts";
import { at, type Finding, type Rule } from "./rule.ts";

/** 3. Arrows come from steps that exist. */
export const arrows: Rule = {
  number: 3,
  sentence: '"after" names only steps that exist. A step starts when all of them have finished.',
  check: (workflow) => {
    const { steps } = workflow;
    const ids = new Set(steps.map(({ id }) => id));
    return steps.flatMap((step) =>
      [...new Set(step.after)]
        .filter((id) => !ids.has(id))
        .map((id) =>
          at(
            step,
            `${called(step, steps)} waits for a step that does not exist: ${quoted(id)}.`,
            () => removeArrow(workflow, step, id),
          ),
        ),
    );
  },
};

/** 4. No step waits for itself. */
export const noCircles: Rule = {
  number: 4,
  sentence: 'No circles through "after". Going back is only possible with a loop.',
  check: (workflow) => {
    const before = stepsBefore(workflow);
    const isBefore = (one: Step, other: Step) => before.get(other.id)?.has(one.id) === true;
    const inCircle = workflow.steps.filter((step) => isBefore(step, step));
    return inCircle.flatMap((step, index) => {
      const circle = inCircle.filter((other) => isBefore(step, other) && isBefore(other, step));
      if (inCircle.slice(0, index).some((earlier) => circle.includes(earlier))) return [];
      const names = circle.map((other) => called(other, workflow.steps));
      const text =
        names.length === 1
          ? `${names[0]} waits for itself, so it can never start.`
          : `${names.slice(0, -1).join(", ")} and ${names.at(-1)} wait for each other in a circle, so none of them can start.`;
      return [at(step, text)];
    });
  },
};

/** 5. Something can start. */
export const somethingStarts: Rule = {
  number: 5,
  sentence: 'At least one step has an empty "after".',
  check: ({ steps }) => {
    if (steps.some((step) => step.after.length === 0)) return [];
    const text =
      steps.length === 0
        ? "There are no steps yet."
        : "Every step waits for another one, so nothing can start.";
    return [{ stepId: null, text }];
  },
};

/** 6. A loop goes back to work that can be done again. */
export const loopGoesBack: Rule = {
  number: 6,
  sentence:
    "A loop goes from a review or a check back to an earlier agent step that changes files.",
  check: (workflow) => {
    const { steps, loops } = workflow;
    const before = stepsBefore(workflow);
    return loops.flatMap((loop): Finding[] => {
      const from = steps.find(({ id }) => id === loop.from);
      const to = steps.find(({ id }) => id === loop.backTo);
      if (!from || !to) {
        const text = "A loop leads to a step that does not exist.";
        return [
          { stepId: from?.id ?? to?.id ?? null, text, mends: [() => removeLoop(workflow, loop)] },
        ];
      }
      const name = called(from, steps);
      if (from.kind !== "review" && from.kind !== "check") {
        return [at(from, `${name} sends the work back, but only a review or a check can do that.`)];
      }
      if (isWriter(to) && before.get(from.id)?.has(to.id)) return [];
      const text = `${name} must send the work back to an earlier step that changes files.`;
      return [at(from, text)];
    });
  },
};

/** 7. A loop ends. */
export const loopEnds: Rule = {
  number: 7,
  sentence:
    'Every loop has "max" from 1 to 5: how often the work can go back. 2 means at most 3 rounds.',
  check: (workflow) =>
    workflow.loops
      .filter(({ max }) => !Number.isInteger(max) || max < 1 || max > 5)
      .map((loop) => {
        const from = workflow.steps.find(({ id }) => id === loop.from);
        const name = from ? called(from, workflow.steps) : "A loop";
        return {
          stepId: from?.id ?? null,
          text: `${name} needs a limit for how often it sends the work back, from 1 to 5.`,
          mends: [() => setLimit(workflow, loop, 3)],
        };
      }),
};

/** 8. Two steps never change files at the same time. */
export const oneWriterAtATime: Rule = {
  number: 8,
  sentence:
    "Two steps that change files must never be able to run at the same time. Put one after the other.",
  check: (workflow) => {
    const before = stepsBefore(workflow);
    const writers = workflow.steps.filter(isWriter);
    return writers.flatMap((second, index) =>
      writers
        .slice(0, index)
        .filter(
          (first) => !before.get(first.id)?.has(second.id) && !before.get(second.id)?.has(first.id),
        )
        .map((first) => {
          const names = `${called(first, workflow.steps)} and ${called(second, workflow.steps)}`;
          return at(
            second,
            `${names} could change files at the same time.`,
            () => waitFor(workflow, second, first.id),
            () => waitFor(workflow, first, second.id),
          );
        }),
    );
  },
};

/** 9. Somebody or something looks at every change. */
export const changesAreChecked: Rule = {
  number: 9,
  sentence: "Every step that changes files is followed, later on, by a check or a review.",
  check: (workflow) => {
    const { steps } = workflow;
    const before = stepsBefore(workflow);
    const checks = steps.filter(({ kind }) => kind === "check" || kind === "review");
    return steps
      .filter(isWriter)
      .filter((step) => !checks.some(({ id }) => before.get(id)?.has(step.id)))
      .map((step) => {
        const last = lastChangeAfter(workflow, step, before);
        return at(
          step,
          asSentence(`Nothing checks the work of ${called(step, steps)}`),
          () => checkAgain(workflow, last),
          () => reviewAfter(workflow, last),
          () => reviewAfter(workflow, step),
        );
      });
  },
};
