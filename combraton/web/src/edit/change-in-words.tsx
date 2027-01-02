// "Change the drawing" in words: the person asks in the Plan, and keeps or takes back over the drawing
// what the agent made of it.
import type { CallError, WorkView } from "@combraton/drawing/views";
import * as Equal from "effect/Equal";
import { use, useState } from "react";

import { Strip, stripRow } from "../bars/strip.tsx";
import { useCalls } from "../calls.ts";
import { Button } from "../parts/button.tsx";
import { smallFieldLook } from "../parts/field.tsx";
import { scrollIntoSight } from "../parts/into-sight.ts";
import { KeptUnsaved } from "../parts/kept-unsaved.ts";
import { useLost } from "../parts/lost.ts";
import { ProblemNote } from "../parts/problem-note.tsx";
import { asCallError } from "../problems.ts";
import { RunPressedContext } from "../work/use-start-run.ts";
import { bringTogether } from "./bring-together.ts";
import { whyNotAsk } from "./checks.ts";
import type { Asked, DrawingStore } from "./drawing-store.ts";
import { useDrawingEdits } from "./use-drawing-edits.ts";
import { whyBusy } from "./writing.ts";

// What the person typed and did not send, by the work it is for. A look elsewhere loses none of it.
const typed = new KeptUnsaved<string>();

const isAnswered = (work: WorkView, asked: Asked) =>
  (work.drawnBy?.startedAt ?? null) !== asked.drawnAt ||
  work.lastChange !== asked.lastChange ||
  !Equal.equals(work.workflow, asked.shown);

// What the agent did, and the way back.
function Answer({
  work,
  store,
  asked,
}: {
  readonly work: WorkView;
  readonly store: DrawingStore;
  readonly asked: Asked;
}) {
  const changed = !Equal.equals(work.workflow, asked.shown);
  // The drawing as it came. Going back takes out what the agent did, and nothing that came later.
  const [answer] = useState(() => ({ workflow: work.workflow, values: work.values }));
  const goBack = () => {
    const { workflow, values } = answer;
    if (workflow) {
      store.change((now) => bringTogether({ workflow, values }, now, asked.before).drawing, {
        // Not "Codex now also does ...": going back adds nothing that was not there.
        say: "Back to the drawing from before you asked.",
      });
    }
    store.forget();
  };
  return (
    <Strip>
      <div role="status" className={stripRow}>
        <p className="min-w-0 flex-1 basis-60 font-semibold wrap-anywhere">{work.lastChange}</p>
        <Button size="small" look="main" onClick={() => store.forget()}>
          {changed ? "Keep it" : "OK"}
        </Button>
        {changed ? (
          <Button size="small" onClick={goBack}>
            Go back
          </Button>
        ) : null}
      </div>
    </Strip>
  );
}

/** Over the drawing, once an agent has changed it as asked: what it did, and the way back. */
export function ChangeAnswered({ work }: { readonly work: WorkView }) {
  const { asked, store } = useDrawingEdits(work);
  if (asked === null || !isAnswered(work, asked)) return null;
  return <Answer {...{ work, store, asked }} />;
}

// Asks the agent of the server, and keeps the drawing of before for the way back.
function useAsk(work: WorkView, held: string | null, words: string, onSent: () => void) {
  const { askForChange } = useCalls();
  const { drawing, store } = useDrawingEdits(work);
  const { presses, giveUp } = use(RunPressedContext);
  const [refused, setRefused] = useState<{ problem: CallError; presses: number } | null>(null);
  const ask = async () => {
    const { workId, workflow, lastChange } = work;
    if (held !== null || words.trim() === "" || !workflow || !drawing) return;
    setRefused(null);
    giveUp();
    const drawnAt = work.drawnBy?.startedAt ?? null;
    store.ask({ before: drawing, shown: workflow, lastChange, drawnAt });
    try {
      await askForChange({ workId, words: words.trim() });
      onSent();
    } catch (error) {
      store.forget();
      setRefused({ problem: asCallError(error), presses });
    }
  };
  // Another press on Run since then has an answer of its own.
  return { ask, problem: refused?.presses === presses ? refused.problem : null };
}

// The field can stand at the lower edge of the Plan, and a refusal under it would not be seen.
const intoSight = (note: HTMLElement | null) => scrollIntoSight(note);

/** The field, and why nothing can be sent now. While an agent is asked it is off. */
export function ChangeInWords({ work }: { readonly work: WorkView }) {
  const edits = useDrawingEdits(work);
  const { workId } = work;
  const [words, setWords] = useState(() => typed.get(workId) ?? "");
  const { asked, drawing } = edits;
  const answer = "Say over the drawing first whether you keep the last change.";
  const waits = asked !== null && isAnswered(work, asked) ? answer : null;
  const lost = useLost() === null ? null : "It can be sent when this page is connected again.";
  const busy = whyBusy(work);
  const writes = busy === null ? null : `It can be sent when that is done: ${busy}.`;
  const held = drawing === null ? null : (lost ?? waits ?? writes ?? whyNotAsk(edits, drawing));
  const type = (next: string) => {
    setWords(next);
    if (next.trim() === "") typed.delete(workId);
    else typed.set(workId, next, "Your words in “Change the drawing”");
  };
  const { ask, problem } = useAsk(work, held, words, () => type(""));
  return (
    <form
      className="flex flex-col gap-1.5"
      onSubmit={(event) => {
        event.preventDefault();
        void ask();
      }}
    >
      <div className="flex gap-1.5">
        <input
          aria-label="What should be different?"
          placeholder="For example: let Codex review it too"
          value={words}
          onChange={(event) => type(event.target.value)}
          className={smallFieldLook}
        />
        <Button
          type="submit"
          size="small"
          disabled={held !== null || words.trim() === "" || asked !== null}
        >
          Send
        </Button>
      </div>
      {held !== null && words.trim() !== "" ? <p className="text-xs">{held}</p> : null}
      {problem === null ? null : (
        <div ref={intoSight}>
          <ProblemNote problem={problem} />
        </div>
      )}
    </form>
  );
}
