// The notes that agents wrote down during a run. The person keeps or drops each one.
import { agentNames } from "@combraton/drawing";
import type { NoteView } from "@combraton/drawing/views";
import { useId, useRef, useState } from "react";

import { useCalls } from "../calls.ts";
import { Button } from "../parts/button.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { useSend } from "../use-send.ts";
import { YouSaid } from "../memory/you-said.tsx";
import { counted } from "./words.ts";

const kinds = { decision: "Decided", finding: "Found out", rejected: "Turned down" };

/** What the person has said about each note on this screen: `true` for keep, `false` for drop. */
export type Decided = ReadonlyMap<string, boolean>;

type OnDecided = (memoryIds: readonly string[], keep: boolean) => void;

// One lock for the whole list, so that two decisions never cross on their way. A button is never
// turned off, which would drop the keyboard: it looks held, and a click does nothing until the
// answer is here. `from` says where to show why it did not work.
function useDecide(onDecided: OnDecided) {
  const { decideMemory } = useCalls();
  const sending = useSend();
  const [from, setFrom] = useState("");
  const isBusy = sending.off && !sending.sent;
  return {
    isBusy,
    problemOf: (asked: string) => (asked === from ? sending.problem : null),
    decide: (asked: string, memoryIds: readonly string[], keep: boolean) => {
      if (isBusy) return;
      setFrom(asked);
      void sending.send(async () => {
        await decideMemory({ memoryIds, keep });
        onDecided(memoryIds, keep);
      });
    },
  };
}

type Deciding = ReturnType<typeof useDecide>;

const held = "aria-disabled:cursor-default aria-disabled:opacity-64";

const standing = (kept: boolean | undefined, quote: string | undefined): string => {
  if (kept === undefined) return quote === undefined ? "Not confirmed." : "";
  return kept ? "You kept it." : "You dropped it.";
};

function Note({
  note,
  kept,
  deciding,
}: {
  readonly note: NoteView;
  readonly kept: boolean | undefined;
  readonly deciding: Deciding;
}) {
  const { isBusy, decide } = deciding;
  const problem = deciding.problemOf(note.memoryId);
  const id = useId();
  const choice = (keep: boolean, words: string) => (
    <Button
      size="small"
      className={`aria-pressed:bg-accent aria-pressed:font-semibold ${held}`}
      aria-pressed={kept === keep}
      aria-disabled={isBusy || undefined}
      aria-describedby={id}
      onClick={() => {
        if (kept !== keep) decide(note.memoryId, [note.memoryId], keep);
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
            {note.by === "person" ? "You" : agentNames[note.by]} wrote this.{" "}
            {standing(kept, note.quote)}
          </p>
          {kept === undefined && note.quote !== undefined ? (
            <YouSaid quote={note.quote} className="text-xs text-muted-foreground" />
          ) : null}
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
  deciding,
}: {
  readonly open: readonly string[];
  readonly deciding: Deciding;
}) {
  const { isBusy, decide } = deciding;
  const problem = deciding.problemOf("all");
  const choice = (keep: boolean, words: string) => (
    <Button
      size="small"
      look={keep ? "normal" : "quiet"}
      className={held}
      aria-disabled={isBusy || undefined}
      onClick={() => decide("all", open, keep)}
    >
      {words}
    </Button>
  );
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-muted-foreground">
          {counted(open.length, "note")} not confirmed yet.
        </span>
        {choice(true, "Keep all")}
        {choice(false, "Drop all")}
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
  const deciding = useDecide((memoryIds, keep) => {
    // The buttons for all go away with the last open note, so the keyboard goes to the notes.
    if (memoryIds.length > 1) list.current?.focus();
    onDecided(memoryIds, keep);
  });
  if (notes.length === 0) return <p>No agent wrote a note.</p>;
  const keptOf = (note: NoteView) =>
    decided.get(note.memoryId) ?? (note.confirmed ? true : undefined);
  const open = notes
    .filter((note) => keptOf(note) === undefined && note.quote === undefined)
    .map((note) => note.memoryId);
  return (
    <>
      {open.length > 1 ? <All open={open} deciding={deciding} /> : null}
      <ul
        ref={list}
        tabIndex={-1}
        aria-label="Notes from the agents"
        className="divide-y outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {notes.map((note) => (
          <Note key={note.memoryId} note={note} kept={keptOf(note)} deciding={deciding} />
        ))}
      </ul>
    </>
  );
}
