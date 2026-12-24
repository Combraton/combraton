import type { WorkView } from "@combraton/drawing/views";
import * as Equal from "effect/Equal";
import { useState } from "react";

import { useCalls } from "../calls.ts";
import { Button } from "../parts/button.tsx";
import { fieldLook } from "../parts/field.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { useSend } from "../use-send.ts";
import { type Asked, askedBefore, forgetAsked, rememberAsked } from "./asked.ts";
import type { Drawing, DrawingStore } from "./drawing-store.ts";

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
  const goBack = () => {
    store.change(() => asked.before);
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
  busy,
  onAsk,
  onFailed,
}: {
  readonly workId: string;
  readonly busy: boolean;
  readonly onAsk: () => void;
  readonly onFailed: () => void;
}) {
  const { askForChange } = useCalls();
  const sending = useSend();
  const [words, setWords] = useState("");
  const ask = async () => {
    if (words.trim() === "") return;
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
        <Button type="submit" disabled={busy || words.trim() === "" || sending.off}>
          Change it
        </Button>
      </div>
      {sending.problem ? <ProblemNote problem={sending.problem} /> : null}
    </form>
  );
}

/** "What should be different?": an agent draws it anew, and the person keeps it or goes back. */
export function ChangeInWords({
  work,
  drawing,
  store,
  busy,
}: {
  readonly work: WorkView;
  readonly drawing: Drawing;
  readonly store: DrawingStore;
  /** An edit is being saved. The agent must get the drawing with it. */
  readonly busy: boolean;
}) {
  const [asked, setAsked] = useState(() => askedBefore(store));
  const answered =
    asked &&
    ((work.drawnBy?.startedAt ?? null) !== asked.drawnAt ||
      work.lastChange !== asked.lastChange ||
      !Equal.equals(work.workflow, asked.shown));
  const done = () => {
    forgetAsked(store);
    setAsked(null);
  };
  const remember = () => {
    const { workflow, lastChange } = work;
    if (!workflow) return;
    const drawnAt = work.drawnBy?.startedAt ?? null;
    const before = { before: drawing, shown: workflow, lastChange, drawnAt };
    rememberAsked(store, before);
    setAsked(before);
  };
  if (asked && answered) return <Answer work={work} store={store} asked={asked} onDone={done} />;
  return <Ask workId={work.workId} busy={busy} onAsk={remember} onFailed={done} />;
}
