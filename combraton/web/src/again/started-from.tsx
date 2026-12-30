// What the chat of the whole workflow says of a run from a step: where the person started it, and what
// it took over from the older run.
import { isChatCard, type Step } from "@combraton/drawing";
import type { RunView, StepView } from "@combraton/drawing/views";
import { CheckIcon, XIcon } from "lucide-react";
import { useId } from "react";

import { StepName } from "../ask/step-names.tsx";
import { timeOf } from "../ask/time.ts";
import { useNow } from "../parts/use-now.ts";
import { isOver } from "../receipt/words.ts";
import { stepName } from "../work/reading.ts";
import { begunOf, unlessWords } from "./from-step-words.ts";
import { stepsWords } from "./start-words.ts";

/** "You started from step 4, “Look at the cause”.", or `null` for a run from the first step. */
export function startedWords(run: RunView): string | null {
  const begun = begunOf(run);
  if (!begun) return null;
  const { stepId } = begun;
  return `You started from ${stepsWords(run, [stepId])}, “${stepName(run.workflow, stepId)}”.`;
}

interface Taken {
  readonly step: Step;
  readonly view: StepView;
}

// The person's own chat is from no run. A step that the work was sent back to since has run here.
const takenIn = ({ workflow, steps }: RunView): readonly Taken[] =>
  workflow.steps.flatMap((step) => {
    const view = steps.find(({ stepId }) => stepId === step.id);
    return view?.reused && !isChatCard(step) ? [{ step, view }] : [];
  });

// The copy of this run began with the files of these steps, so they stand among its changes and are merged
// with it. Time and money count only where an agent worked.
function countWords(run: RunView, taken: readonly Taken[]): string {
  const { workflow, steps } = run;
  const isOne = taken.length === 1;
  const [these, their, they] = isOne
    ? ["This step", "Its", "it"]
    : ["These steps", "Their", "they"];
  const here = steps.filter(({ reused }) => !reused).map(({ stepId }) => stepId);
  const unless = unlessWords(
    workflow,
    here,
    taken.map(({ step }) => step.id),
  );
  const again = isOver(run)
    ? "did not run again"
    : `${isOne ? "does" : "do"} not run again${unless}`;
  const files = taken.some(({ step }) => step.kind === "agent" && step.files === "changes")
    ? `, and the files ${they} changed are part of it`
    : "";
  return `${these} ${again}. ${their} time does not count for this run${files}.`;
}

function TakenStep({ step, view }: Taken) {
  const hasFailed = view.state === "failed";
  const Sign = hasFailed ? XIcon : CheckIcon;
  // What a step gives is written in the drawing. A failed one may not have given it.
  const handedOn = "gives" in step && !hasFailed ? step.gives : view.line;
  return (
    <li className="flex items-start gap-2">
      <Sign aria-hidden className="mt-1 size-3.5 shrink-0 text-muted-foreground" />
      <span className="min-w-0 leading-5.5 wrap-anywhere">
        <StepName name={step.name} /> <span className="ms-1 text-soft">{handedOn}</span>
      </span>
    </li>
  );
}

/** Each step that was taken over with what it handed on, and what of it counts here. */
export function TakenOver({ run }: { readonly run: RunView }) {
  const title = useId();
  const begun = begunOf(run);
  const taken = takenIn(run);
  if (!begun || taken.length === 0) return null;
  return (
    <section
      aria-labelledby={title}
      className="flex flex-col gap-2 rounded-xl border bg-card px-3.5 py-3 text-[0.8125rem]"
    >
      <h3 id={title} className="font-semibold">
        Taken over from run {begun.number}
      </h3>
      <ul className="flex flex-col gap-1.5">
        {taken.map((one) => (
          <TakenStep key={one.step.id} {...one} />
        ))}
      </ul>
      <p className="leading-4.75 text-muted-foreground">{countWords(run, taken)}</p>
    </section>
  );
}

/** Both, over the examples of a chat in which nobody has asked anything. */
export function StartedFrom({ run }: { readonly run: RunView | null }) {
  const now = useNow(true, 60_000);
  const words = run && startedWords(run);
  if (!run || words === null) return null;
  return (
    <div className="flex flex-col gap-5 px-5 pt-4.5">
      <p className="text-[0.8125rem] leading-4.5 text-muted-foreground">
        <time dateTime={run.startedAt} className="me-1.75">
          {timeOf(run.startedAt, now)}
        </time>
        {words}
      </p>
      <TakenOver run={run} />
    </div>
  );
}
