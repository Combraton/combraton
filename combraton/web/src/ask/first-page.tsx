// What stands in the chat of a whole workflow before the first words in it.
import type { RunView, WorkView } from "@combraton/drawing/views";
import { CircleQuestionMarkIcon, SearchIcon, TerminalIcon } from "lucide-react";

import { DrawingIcon } from "../parts/drawing-icon.tsx";
import { shownWorkflow } from "../work/reading.ts";
import { addToBox } from "./box-store.ts";
import { goToBox } from "./go-to-box.ts";
import { askAbout, type Question, questionsFor } from "./questions.ts";

const signs = {
  question: CircleQuestionMarkIcon,
  command: TerminalIcon,
  gap: SearchIcon,
  change: DrawingIcon,
};

function Example({ workId, about, text }: Question & { readonly workId: string }) {
  const Sign = signs[about];
  return (
    <li>
      <button
        type="button"
        // It is only written down: the person can change it, and sends it themselves.
        onClick={() => {
          addToBox(workId, text);
          goToBox();
        }}
        className="flex w-full cursor-pointer items-center gap-2.5 rounded-[10px] border border-input bg-card px-3 py-2.5 text-start text-sm font-medium outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Sign aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1 wrap-anywhere">{text}</span>
      </button>
    </li>
  );
}

/** Says what this chat can do and what it cannot, with questions to begin with. */
export function FirstPage({
  work,
  run,
}: {
  readonly work: WorkView;
  readonly run: RunView | null;
}) {
  const isBeingDrawn = run === null && work.state === "drawing";
  const hasCards = shownWorkflow(work, run)?.steps.some(({ kind }) => kind === "agent") ?? false;
  const questions = questionsFor(work, run);
  return (
    <div className="my-auto flex flex-col gap-4.5 px-5 pt-6 pb-4.5 text-sm">
      <div className="flex flex-col gap-1.25">
        <h3 className="text-base font-bold">{askAbout(work, run)}</h3>
        <p className="leading-5.25 text-soft">
          {isBeingDrawn
            ? "You can ask already. The agent that answers sees the drawing once it is done."
            : "This chat can read the goal, the drawing and every step. It can propose a change to the drawing. Nothing changes before you press Apply."}
        </p>
      </div>
      {questions.length > 0 ? (
        <section aria-labelledby="ask-examples" className="flex flex-col gap-2">
          <h4 id="ask-examples" className="text-[0.8125rem] font-semibold">
            For example
          </h4>
          <ul className="flex flex-col gap-2">
            {questions.map((question) => (
              <Example key={question.text} workId={work.workId} {...question} />
            ))}
          </ul>
        </section>
      ) : null}
      <p className="text-[0.8125rem] leading-4.75 text-muted-foreground">
        It cannot press Run or Merge, give a permission, or answer a question that is meant for you.
        {hasCards ? " To talk to one agent, choose its card." : null}
      </p>
    </div>
  );
}
