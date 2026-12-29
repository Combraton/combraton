import { fieldsInSentence, type Step, type WrittenField } from "@combraton/drawing";
import type { WorkView } from "@combraton/drawing/views";
import { CheckIcon, PencilIcon, SquareIcon } from "lucide-react";

import { useCalls } from "../calls.ts";
import { agentNames } from "../parts/agent-mark.tsx";
import { Button } from "../parts/button.tsx";
import { NoteBox } from "../parts/note-box.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { useSend } from "../use-send.ts";
import type { Changes } from "./store-state.ts";
import { aboutAgent, takeWords, takeWordsBack, type WritingNow } from "./writing.ts";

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

const isEmpty = ({ was }: WrittenField) => was.trim() === "";

// What the agent wrote, and what stood there before. The name can be far from this box, and what a step
// hands on stands in a closed line, so more than one field is named.
function whatItWrote(fields: readonly WrittenField[]): string {
  const [first] = fields;
  if (first === undefined) return "";
  const wrote = `It wrote ${fieldsInSentence(fields, "the step")}.`;
  if (fields.length > 1) {
    const isNew = fields.every(isEmpty);
    return `${wrote} ${isNew ? "All of that was empty before." : "“Go back” brings back what stood there."}`;
  }
  if (first.field === "name" && isEmpty(first)) return "The step had no name before.";
  if (first.field === "gives" || first.field === "answers") return wrote;
  return isEmpty(first) ? "Your text was empty before." : "Another text was here before.";
}

function Written({
  now: { agent, words, fields },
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
      <p>{whatItWrote(fields)} The rule passes now.</p>
    </NoteBox>
  );
}

const nameOfField: Readonly<Record<WrittenField["field"], string>> = {
  name: "Name",
  brief: "What it is told",
  gives: "What it hands on",
  command: "Command that must pass",
  question: "What you are asked",
  answers: "Answers",
};

function Twice({
  now: { agent, words, fields },
  store,
  decided,
  isOff,
}: Decides & { readonly now: State<"twice">; readonly store: Changes }) {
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
          {/* The server knows with the change itself that this is decided. */}
          <Button size="small" onClick={() => store.change((now) => takeWords(now, words))}>
            {fields.length === 1 ? "Take this one" : "Take these"}
          </Button>
        </>
      }
    >
      <dl className="flex max-h-60 flex-col gap-1.5 overflow-auto">
        {fields.map(({ field, is }) => (
          <div key={field}>
            <dt className="font-semibold">{nameOfField[field]}</dt>
            <dd className="whitespace-pre-wrap wrap-anywhere">{is}</dd>
          </div>
        ))}
      </dl>
    </NoteBox>
  );
}

/** What an agent writes, or wrote, into the open step, and what the person says to that. */
export function WritingBox({
  work,
  now,
  step,
  store,
}: {
  readonly work: WorkView;
  readonly now: Exclude<WritingNow, { readonly state: "failed" }>;
  readonly step: Step;
  readonly store: Changes;
}) {
  const { stopDrawing } = useCalls();
  const { off, problem, send } = useSend();
  const decides = { decided: () => void send(() => stopDrawing(aboutAgent(work))), isOff: off };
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
