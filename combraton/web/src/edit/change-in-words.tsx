import type { WorkView } from "@combraton/drawing/views";
import * as Equal from "effect/Equal";
import { useState } from "react";

import { useCalls } from "../calls.ts";
import { Button } from "../parts/button.tsx";
import { fieldLook } from "../parts/field.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { useSend } from "../use-send.ts";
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
    <div role="status" className="flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2">
      <p className="min-w-0 flex-1 basis-60 text-sm font-medium">{work.lastChange}</p>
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

// The one field, and what stands in the way of sending it.
function Ask({
  workId,
  held,
  onAsk,
  onFailed,
}: {
  readonly workId: string;
  readonly held: string | null;
  readonly onAsk: () => void;
  readonly onFailed: () => void;
}) {
  const { askForChange } = useCalls();
  const sending = useSend();
  const [words, setWords] = useState("");
  const ask = async () => {
    if (held !== null || words.trim() === "") return;
    onAsk();
    const sent = await sending.send(() => askForChange({ workId, words: words.trim() }));
    if (sent) setWords("");
    else onFailed();
  };
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        void ask();
      }}
    >
      <div className="flex gap-2">
        <input
          aria-label="What should be different?"
          placeholder="What should be different? For example: let Codex review it too"
          value={words}
          onChange={(event) => setWords(event.target.value)}
          className={fieldLook}
        />
        <Button type="submit" disabled={held !== null || words.trim() === "" || sending.off}>
          Change it
        </Button>
      </div>
      {held !== null && words.trim() !== "" ? <p className="text-xs">{held}</p> : null}
      {sending.problem ? <ProblemNote problem={sending.problem} /> : null}
    </form>
  );
}

/** "What should be different?": an agent draws it anew, and the person keeps it or goes back. */
export function ChangeInWords({
  work,
  drawing,
  store,
  held,
}: {
  readonly work: WorkView;
  readonly drawing: Drawing;
  readonly store: DrawingStore;
  /** Why the agent cannot be asked now: it must get the drawing that the page shows. */
  readonly held: string | null;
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
  return <Ask workId={work.workId} held={held} onAsk={remember} onFailed={done} />;
}
