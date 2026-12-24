// The notes that agents wrote down during a run. The person keeps or drops each one.
import { agentNames } from "@combraton/drawing";
import type { NoteView } from "@combraton/drawing/views";
import { useId, useRef } from "react";

import { useCalls } from "../calls.ts";
import { Button } from "../parts/button.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { useSend } from "../use-send.ts";
import { counted } from "./words.ts";

const kinds = { decision: "Decided", finding: "Found out", rejected: "Turned down" };

/** What the person has said about each note on this screen: `true` for keep, `false` for drop. */
export type Decided = ReadonlyMap<string, boolean>;

type OnDecided = (memoryIds: readonly string[], keep: boolean) => void;

// Sends one decision. A button is never turned off, which would drop the keyboard: a click that
// comes while the last one is under way does nothing.
function useDecide(onDecided: OnDecided) {
  const { decideMemory } = useCalls();
  const sending = useSend();
  const isBusy = sending.off && !sending.sent;
  const decide = (memoryIds: readonly string[], keep: boolean) => {
    if (isBusy) return;
    void sending.send(async () => {
      await decideMemory({ memoryIds, keep });
      onDecided(memoryIds, keep);
    });
  };
  return { problem: sending.problem, decide };
}

const standing = (kept: boolean | undefined): string => {
  if (kept === undefined) return "Not confirmed.";
  return kept ? "You kept it." : "You dropped it.";
};

function Note({
  note,
  kept,
  onDecided,
}: {
  readonly note: NoteView;
  readonly kept: boolean | undefined;
  readonly onDecided: OnDecided;
}) {
  const { problem, decide } = useDecide(onDecided);
  const id = useId();
  const choice = (keep: boolean, words: string) => (
    <Button
      size="small"
      className="aria-pressed:bg-accent aria-pressed:font-semibold"
      aria-pressed={kept === keep}
      aria-describedby={id}
      onClick={() => {
        if (kept !== keep) decide([note.memoryId], keep);
      }}
    >
      {words}
    </Button>
  );
  return (
    <li className="flex flex-col gap-1 py-2">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p id={id} className={kept === false ? "text-muted-foreground line-through" : ""}>
            <span className="font-medium">{kinds[note.kind]}:</span> {note.text}
          </p>
          <p className="text-xs text-muted-foreground">
            {note.by === "person" ? "You" : agentNames[note.by]} wrote this. {standing(kept)}
          </p>
        </div>
        {choice(true, "Keep")}
        {choice(false, "Drop")}
      </div>
      {problem ? <ProblemNote problem={problem} /> : null}
    </li>
  );
}

function All({
  open,
  onDecided,
}: {
  readonly open: readonly string[];
  readonly onDecided: OnDecided;
}) {
  const { problem, decide } = useDecide(onDecided);
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-muted-foreground">
          {counted(open.length, "note")} not confirmed yet.
        </span>
        <Button size="small" onClick={() => decide(open, true)}>
          Keep all
        </Button>
        <Button size="small" look="quiet" onClick={() => decide(open, false)}>
          Drop all
        </Button>
      </div>
      {problem ? <ProblemNote problem={problem} /> : null}
    </>
  );
}

/** Every note of the agents with its choice, and one choice for all that are still open. */
export function Notes({
  notes,
  decided,
  onDecided,
}: {
  readonly notes: readonly NoteView[];
  readonly decided: Decided;
  readonly onDecided: OnDecided;
}) {
  const list = useRef<HTMLUListElement>(null);
  if (notes.length === 0) return <p>No agent wrote a note.</p>;
  const keptOf = (note: NoteView) =>
    decided.get(note.memoryId) ?? (note.confirmed ? true : undefined);
  const open = notes.filter((note) => keptOf(note) === undefined).map((note) => note.memoryId);
  // The buttons for all go away with the last open note, so the keyboard goes to the notes.
  const decidedAll: OnDecided = (memoryIds, keep) => {
    list.current?.focus();
    onDecided(memoryIds, keep);
  };
  return (
    <>
      {open.length > 1 ? <All open={open} onDecided={decidedAll} /> : null}
      <ul
        ref={list}
        tabIndex={-1}
        aria-label="Notes from the agents"
        className="divide-y outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {notes.map((note) => (
          <Note key={note.memoryId} note={note} kept={keptOf(note)} onDecided={onDecided} />
        ))}
      </ul>
    </>
  );
}
