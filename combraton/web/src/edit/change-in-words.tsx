import type { CallError, WorkView } from "@combraton/drawing/views";
import * as Equal from "effect/Equal";
import { useState } from "react";

import { useCalls } from "../calls.ts";
import { Button } from "../parts/button.tsx";
import { smallFieldLook } from "../parts/field.tsx";
import { useWarnBeforeClose } from "../parts/warn-before-close.ts";
import { asCallError } from "../problems.ts";
import { bringTogether } from "./bring-together.ts";
import type { Asked, Drawing, DrawingStore } from "./drawing-store.ts";

// What the agent did, and the way back.
function Answer({
  work,
  store,
  asked,
  onDone,
}: {
  readonly work: WorkView;
  readonly store: DrawingStore;
  readonly asked: Asked;
  readonly onDone: () => void;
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
    onDone();
  };
  return (
    <div
      role="status"
      className="flex basis-full flex-wrap items-center gap-2 rounded-md bg-muted/60 px-2 py-1.5"
    >
      <p className="min-w-0 flex-1 basis-60 font-semibold wrap-anywhere">{work.lastChange}</p>
      <Button size="small" look="main" onClick={onDone}>
        {changed ? "Keep it" : "OK"}
      </Button>
      {changed ? (
        <Button size="small" onClick={goBack}>
          Go back
        </Button>
      ) : null}
    </div>
  );
}

interface AskProps {
  readonly workId: string;
  readonly held: string | null;
  readonly onAsk: () => void;
  readonly onFailed: (problem: CallError) => void;
}

// The one field, and why nothing can be sent now.
function Ask({ workId, held, onAsk, onFailed }: AskProps) {
  const { askForChange } = useCalls();
  // Once the server has said yes, it stays off: the drawing now belongs to the agent.
  const [isOff, setIsOff] = useState(false);
  const [words, setWords] = useState("");
  useWarnBeforeClose(words.trim() !== "", "Your words in “Change the drawing”");
  const ask = async () => {
    if (held !== null || words.trim() === "") return;
    onAsk();
    setIsOff(true);
    try {
      await askForChange({ workId, words: words.trim() });
      setWords("");
    } catch (error) {
      setIsOff(false);
      onFailed(asCallError(error));
    }
  };
  return (
    <form
      className="flex min-w-[min(12.5rem,100%)] flex-[0_1_17rem] flex-col gap-1.5 @max-xl:flex-1 @max-xl:basis-full"
      onSubmit={(event) => {
        event.preventDefault();
        void ask();
      }}
    >
      <div className="flex gap-1.5">
        <input
          aria-label="What should be different?"
          aria-description="For example: let Codex review it too"
          placeholder="Change the drawing"
          value={words}
          onChange={(event) => setWords(event.target.value)}
          className={smallFieldLook}
        />
        <Button type="submit" size="small" disabled={held !== null || words.trim() === "" || isOff}>
          Send
        </Button>
      </div>
      {held !== null && words.trim() !== "" ? <p className="text-xs">{held}</p> : null}
    </form>
  );
}

/** "Change the drawing": an agent draws it anew, and the person keeps it or goes back. */
export function ChangeInWords({
  work,
  drawing,
  store,
  held,
  onProblem,
}: {
  readonly work: WorkView;
  readonly drawing: Drawing;
  readonly store: DrawingStore;
  /** Why the agent cannot be asked now: it must get the drawing that the page shows. */
  readonly held: string | null;
  /** Shows why asking did not work, or clears it. The page has one place for its problems. */
  readonly onProblem: (problem: CallError | null) => void;
}) {
  const [asked, setAsked] = useState(store.asked);
  const answered =
    asked &&
    ((work.drawnBy?.startedAt ?? null) !== asked.drawnAt ||
      work.lastChange !== asked.lastChange ||
      !Equal.equals(work.workflow, asked.shown));
  const done = () => {
    store.forget();
    setAsked(null);
  };
  const remember = () => {
    const { workflow, lastChange } = work;
    if (!workflow) return;
    const drawnAt = work.drawnBy?.startedAt ?? null;
    const before = { before: drawing, shown: workflow, lastChange, drawnAt };
    store.ask(before);
    setAsked(before);
  };
  if (asked && answered) return <Answer work={work} store={store} asked={asked} onDone={done} />;
  const failed = (problem: CallError) => {
    done();
    onProblem(problem);
  };
  const ask = () => {
    onProblem(null);
    remember();
  };
  return <Ask workId={work.workId} held={held} onAsk={ask} onFailed={failed} />;
}
