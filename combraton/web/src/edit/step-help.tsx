// What is wrong at the open step, right where it is mended, and who can mend it.
import { missingWords, type Problem, type Step } from "@combraton/drawing";
import type { WorkView } from "@combraton/drawing/views";
import { TriangleAlertIcon } from "lucide-react";
import { use } from "react";

import { sortProblems } from "../bars/rule-list.ts";
import { useCalls } from "../calls.ts";
import { useHost } from "../host.ts";
import { needsProposal } from "../mending/needs-proposal.ts";
import { ProposeMending } from "../mending/propose-mending.tsx";
import { agentNames } from "../parts/agent-mark.tsx";
import { Button } from "../parts/button.tsx";
import { NoteBox } from "../parts/note-box.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { type Sending, useSend } from "../use-send.ts";
import { RunPressedContext } from "../work/use-start-run.ts";
import { problemKey } from "./checks.ts";
import { mainText } from "./clash-words.ts";
import type { Drawing } from "./drawing-store.ts";
import { FixButton } from "./problem-list.tsx";
import { textAtStep } from "./problem-words.ts";
import { whyNotSent } from "./saving-words.ts";
import type { Changes } from "./store-state.ts";
import { useDrawingEdits } from "./use-drawing-edits.ts";
import { WritingBox } from "./writing-box.tsx";
import { stepBeingWritten, stepWords, whoWrites, writingAt } from "./writing.ts";

interface HelpProps {
  /** The work it is a step of. In a template no agent helps. */
  readonly work: WorkView | null;
  readonly step: Step;
  readonly drawing: Drawing;
  readonly store: Changes;
  /** Those of this step. */
  readonly problems: readonly Problem[];
}

const isEmpty = (text: string) => text.trim() === "";

const noTask: Readonly<Record<Step["kind"], readonly [title: string, until: string]>> = {
  agent: ["This step does not say what the agent should do", "You can run when it does."],
  review: ["This step does not say what the agent should do", "You can run when it does."],
  check: ["This check has no command", "You can run when it has one."],
  question: ["This question does not say what it asks", "You can run when it does."],
};

// What is missing in a few words, and until when nothing runs. What it does comes before its name.
function missingAt({
  step,
  drawing,
  missing,
}: Pick<HelpProps, "step" | "drawing"> & {
  readonly missing: readonly Problem[];
}): readonly [string, string] {
  if (isEmpty(mainText(step))) return noTask[step.kind];
  if (isEmpty(step.name)) return ["This step has no name", "You can run when it has one."];
  const all = missing.map((one) => textAtStep(one, drawing));
  return [all.join(" "), "You can run when that is mended."];
}

const small = ["", "the step", "the two steps", "the three steps"];

const stepsBefore = ({ after: { length } }: Step) =>
  length === 0 ? "" : ` and ${small[length] ?? `the ${length} steps`} before`;

// What the agent will know, or why it cannot be asked now: it writes one step at a time.
const whatItCan = (agent: string, step: Step, other: Step | null) =>
  other === null
    ? `${agent} can write it for you from the goal${stepsBefore(step)}.`
    : `${agent} is writing ${stepWords(other)} now. After that it can write this one for you.`;

// The button. The agent writes into the drawing that the server has, so it waits for the last edit.
function WriteForMe({
  work,
  stepId,
  sending,
}: {
  readonly work: WorkView;
  readonly stepId: string;
  readonly sending: Sending;
}) {
  const { askForChange } = useCalls();
  const { giveUp } = use(RunPressedContext);
  const unsent = whyNotSent(useDrawingEdits(work));
  const ask = () => {
    giveUp();
    const mends = { stepId };
    void sending.send(() => askForChange({ workId: work.workId, words: "", mends }));
  };
  return (
    <>
      {/* It takes the place of "Go back". The second click of a double click is not for it. */}
      <Button
        size="small"
        look="main"
        disabled={sending.off || unsent !== null}
        onClick={({ detail }) => detail < 2 && ask()}
      >
        Write it for me
      </Button>
      <span className="text-soft">{unsent ?? "You can go back after."}</span>
    </>
  );
}

// What an agent can write here, and what it will know.
function MissingWords({
  work,
  step,
  drawing,
  missing,
}: Pick<HelpProps, "work" | "step" | "drawing"> & { readonly missing: readonly Problem[] }) {
  const { agents } = useHost();
  const sending = useSend();
  const [title, until] = missingAt({ step, drawing, missing });
  const agent = work && whoWrites(work, agents);
  const other = work && stepBeingWritten(work);
  const failed = work && writingAt(work, step);
  return (
    <>
      <NoteBox
        look="needsYou"
        sign={<TriangleAlertIcon />}
        title={title}
        actions={
          work === null || agent === null || other !== null ? null : (
            <WriteForMe work={work} stepId={step.id} sending={sending} />
          )
        }
      >
        {failed?.state === "failed" ? <p className="wrap-anywhere">{failed.why}</p> : null}
        {work === null ? null : (
          <p className="wrap-anywhere">
            {until}
            {agent === null ? null : ` ${whatItCan(agentNames[agent], step, other)}`}
          </p>
        )}
      </NoteBox>
      {sending.problem ? <ProblemNote problem={sending.problem} /> : null}
    </>
  );
}

// Everything else that is wrong here. Much of it the app can mend at once.
function OtherProblem({
  problem,
  isBroken,
  ...props
}: HelpProps & {
  readonly problem: Problem;
  /** Not only a missing answer, which no agent can give. */
  readonly isBroken: boolean;
}) {
  const { drawing, store, work } = props;
  const text = textAtStep(problem, drawing);
  const fix = <FixButton drawing={drawing} problem={problem} store={store} />;
  if (problem.level === "look") {
    return (
      <div className="flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-sm text-muted-foreground">
        <p className="min-w-32 flex-1 wrap-anywhere">Worth a look: {text}</p>
        {fix}
      </div>
    );
  }
  return (
    <NoteBox look="needsYou" sign={<TriangleAlertIcon />} title={text} actions={fix}>
      {work === null ? null : <p>You can run when that is mended.</p>}
      {work !== null && isBroken && needsProposal(problem, drawing.workflow) ? (
        <ProposeMending work={work} problem={problem} isInPlan={false} />
      ) : null}
    </NoteBox>
  );
}

/** Over the first field of a step: what an agent writes into it, or what is wrong with it. */
export function StepHelp(props: HelpProps) {
  const { work, step, drawing, store, problems } = props;
  const now = work && writingAt(work, step);
  const { missing: answers, broken, looks } = sortProblems(problems, drawing);
  const missing = now?.state === "writing" ? [] : missingWords(broken, step.id);
  const others = [...answers, ...broken, ...looks].filter(
    (one) => !missingWords(broken, step.id).includes(one),
  );
  return (
    <div className="flex flex-col gap-3 empty:hidden">
      {work && now && now.state !== "failed" ? (
        <WritingBox workId={work.workId} now={now} step={step} store={store} />
      ) : null}
      {missing.length > 0 ? (
        // Another try has a button of its own.
        <MissingWords key={work?.drawnBy?.startedAt} {...{ work, step, drawing, missing }} />
      ) : null}
      {others.map((problem) => (
        <OtherProblem
          key={problemKey(problem)}
          {...props}
          problem={problem}
          isBroken={broken.includes(problem)}
        />
      ))}
    </div>
  );
}
