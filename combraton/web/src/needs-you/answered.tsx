// What stands in "Needs you" below what waits: the answers so far, or that nothing waits.
import { oneLine, showCommand } from "@combraton/drawing";
import type { RunView } from "@combraton/drawing/views";

/** One thing that was asked, with the answer of the person. */
export interface GivenAnswer {
  readonly key: string;
  readonly asked: string;
  /** The command, file or tool that a permission was about. */
  readonly about: string | null;
  readonly answer: string;
}

// An answer that was taken over from the first path was not given here.
const answersOf = ({ runId, workflow, steps, answered = [] }: RunView): readonly GivenAnswer[] =>
  steps.flatMap(({ stepId, state, reused, line }) => {
    const byAgent = answered
      .filter((one) => one.stepId === stepId)
      .map(({ requestId, title, detail, answer }) => ({
        key: `${runId} ${requestId}`,
        asked: showCommand(title),
        about: detail === undefined ? null : oneLine(detail),
        answer: showCommand(answer),
      }));
    const step = workflow.steps.find(({ id }) => id === stepId);
    if (step?.kind !== "question" || state !== "done" || reused) return byAgent;
    const own = { key: `${runId} ${stepId}`, asked: step.question, about: null, answer: line };
    return [...byAgent, own];
  });

interface OfRuns {
  /** Those of the work on the page. None over a chat that belongs to no work. */
  readonly runs: readonly RunView[];
}

/** What the person has answered in a piece of work, in the order of its steps. */
export const givenAnswers = ({ runs }: OfRuns): readonly GivenAnswer[] => runs.flatMap(answersOf);

/** What the person has answered in this work, so that they can look it up again. */
export function Answered({ runs }: OfRuns) {
  const answers = givenAnswers({ runs });
  if (answers.length === 0) return null;
  return (
    <section className="text-[0.8125rem]">
      <h3 className="pb-1.5 font-bold text-muted-foreground">Answered</h3>
      <ul>
        {answers.map(({ key, asked, about, answer }) => (
          <li key={key} className="border-t py-1.5 wrap-anywhere whitespace-pre-line">
            <p>{asked}</p>
            {about === null ? null : (
              <p className="line-clamp-3 font-mono text-xs text-muted-foreground">{about}</p>
            )}
            <p className="font-bold">{answer}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Says where a question will show up, while there is none. */
export function NothingWaits({ runs }: OfRuns) {
  const isRunning = runs.some(({ state }) => state === "running");
  return (
    <div className="px-1.5 py-6.5 text-center text-[0.84375rem] text-muted-foreground">
      <p className="mb-1 text-[0.9375rem] font-bold text-foreground">Nothing needs you</p>
      <p>
        {isRunning
          ? "Questions and permission requests will show up here and on their card."
          : "When agents are running, their questions show up here and on their card."}
      </p>
    </div>
  );
}
