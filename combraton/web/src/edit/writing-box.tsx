import type { Step } from "@combraton/drawing";
import { CheckIcon, PencilIcon, SquareIcon } from "lucide-react";

import { useCalls } from "../calls.ts";
import { agentNames } from "../parts/agent-mark.tsx";
import { Button } from "../parts/button.tsx";
import { NoteBox } from "../parts/note-box.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { useSend } from "../use-send.ts";
import { mainText } from "./clash-words.ts";
import type { Changes } from "./store-state.ts";
import { takeWords, takeWordsBack, type WritingNow } from "./writing.ts";

type State<Name extends WritingNow["state"]> = Extract<WritingNow, { readonly state: Name }>;

interface Decides {
  /** Ends it on the server too: the agent stops, or what it wrote waits no longer. */
  readonly decided: () => void;
  readonly isOff: boolean;
}

function Writing({
  now,
  step: { after },
  decided,
  isOff,
}: Decides & { readonly now: State<"writing">; readonly step: Step }) {
  const [before, hands] = after.length === 1 ? ["step", "hands"] : ["steps", "hand"];
  const knows = after.length === 0 ? "" : ` and what the ${before} before ${hands} on`;
  return (
    <NoteBox
      look="working"
      sign={<PencilIcon />}
      title={`${agentNames[now.agent]} is writing it`}
      actions={
        // It takes the place of "Write it for me". The second click of a double click is not for it.
        <Button size="small" disabled={isOff} onClick={({ detail }) => detail < 2 && decided()}>
          <SquareIcon aria-hidden />
          Stop
        </Button>
      }
    >
      <p>
        It gets the goal{knows}. You can go on with other cards. What you write here meanwhile
        stays.
      </p>
    </NoteBox>
  );
}

const isEmpty = (text: string) => text.trim() === "";

function wasBefore(before: Step): string {
  if (isEmpty(mainText(before))) return "Your text was empty before.";
  return isEmpty(before.name) ? "The step had no name before." : "Another text was here before.";
}

function Written({
  now: { agent, words },
  store,
  decided,
  isOff,
}: Decides & { readonly now: State<"written">; readonly store: Changes }) {
  const goBack = () =>
    store.change((drawing) => takeWordsBack(drawing, words), {
      say: "Back to what stood here before.",
    });
  return (
    <NoteBox
      look="quiet"
      sign={<CheckIcon />}
      title={`${agentNames[agent]} wrote this for you`}
      actions={
        <>
          <Button size="small" look="main" disabled={isOff} onClick={decided}>
            Keep it
          </Button>
          <Button size="small" onClick={goBack}>
            Go back
          </Button>
        </>
      }
    >
      <p>{wasBefore(words.before)} The rule passes now.</p>
    </NoteBox>
  );
}

const wholeText = (step: Step) =>
  step.kind === "question"
    ? [step.question, ...step.answers.map(({ say }) => say)].join("\n")
    : mainText(step);

function Twice({
  now: { agent, words },
  store,
  decided,
  isOff,
}: Decides & { readonly now: State<"twice">; readonly store: Changes }) {
  const take = () => {
    store.change((drawing) => takeWords(drawing, words));
    decided();
  };
  return (
    <NoteBox
      look="needsYou"
      sign={<PencilIcon />}
      title={`${agentNames[agent]} wrote this while you wrote too`}
      actions={
        <>
          <Button size="small" look="main" disabled={isOff} onClick={decided}>
            Keep mine
          </Button>
          <Button size="small" disabled={isOff} onClick={take}>
            Take this one
          </Button>
        </>
      }
    >
      <p className="max-h-40 overflow-auto whitespace-pre-wrap wrap-anywhere">
        {wholeText(words.after)}
      </p>
    </NoteBox>
  );
}

/** What an agent writes, or wrote, into the open step, and what the person says to that. */
export function WritingBox({
  workId,
  now,
  step,
  store,
}: {
  readonly workId: string;
  readonly now: Exclude<WritingNow, { readonly state: "failed" }>;
  readonly step: Step;
  readonly store: Changes;
}) {
  const { stopDrawing } = useCalls();
  const { off, problem, send } = useSend();
  const decides = { decided: () => void send(() => stopDrawing({ workId })), isOff: off };
  return (
    <>
      <div role="status">
        {now.state === "writing" ? (
          <Writing {...decides} now={now} step={step} />
        ) : now.state === "written" ? (
          <Written {...decides} now={now} store={store} />
        ) : (
          <Twice {...decides} now={now} store={store} />
        )}
      </div>
      {problem ? <ProblemNote problem={problem} /> : null}
    </>
  );
}
