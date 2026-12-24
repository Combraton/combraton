import type { Pause, RunView } from "@combraton/drawing/views";
import { PauseIcon, TriangleAlertIcon } from "lucide-react";
import { useState } from "react";

import { useCalls } from "../calls.ts";
import { Button } from "../parts/button.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { type Sending, useSend } from "../use-send.ts";

type Asked = "nothing" | "note" | "end";

function RedoNote({
  sending,
  onRedo,
  onCancel,
}: {
  readonly sending: Sending;
  readonly onRedo: (note: string) => void;
  readonly onCancel: () => void;
}) {
  const [note, setNote] = useState("");
  return (
    <form
      className="flex w-full flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        onRedo(note.trim());
      }}
    >
      <textarea
        autoFocus
        aria-label="A note for the new try"
        placeholder="What should be different this time? You can leave this empty."
        rows={2}
        value={note}
        onChange={(event) => setNote(event.target.value)}
        className="w-full rounded-lg border border-input bg-popover px-2 py-1.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
      <div className="flex gap-2">
        <Button type="submit" size="small" disabled={sending.off}>
          Redo the step
        </Button>
        <Button look="quiet" size="small" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

// Ending a run cannot be taken back, so it asks once and says what stays.
function AskToEnd({
  sending,
  onEnd,
  onKeep,
}: {
  readonly sending: Sending;
  readonly onEnd: () => void;
  readonly onKeep: () => void;
}) {
  return (
    <>
      <span className="text-sm">End this run? Finished steps and their files stay.</span>
      <Button look="danger" size="small" disabled={sending.off} onClick={onEnd}>
        End it
      </Button>
      <Button look="quiet" size="small" onClick={onKeep}>
        Keep it
      </Button>
    </>
  );
}

function Actions({ run, pause }: { readonly run: RunView; readonly pause: Pause }) {
  const { continueRun, endRun } = useCalls();
  const sending = useSend();
  const [asked, setAsked] = useState<Asked>("nothing");
  const { runId } = run;
  const goOn = (redo: boolean, note: string) =>
    void sending.send(() => continueRun({ runId, redo, note }));
  const has = (action: Pause["actions"][number]) => pause.actions.includes(action);
  return (
    <div className={`flex flex-wrap items-center gap-2 ${asked === "note" ? "w-full" : ""}`}>
      {asked === "note" ? (
        <RedoNote
          sending={sending}
          onRedo={(note) => goOn(true, note)}
          onCancel={() => setAsked("nothing")}
        />
      ) : asked === "end" ? (
        <AskToEnd
          sending={sending}
          onEnd={() => void sending.send(() => endRun({ runId }))}
          onKeep={() => setAsked("nothing")}
        />
      ) : (
        <>
          {has("continue") ? (
            <Button look="main" size="small" disabled={sending.off} onClick={() => goOn(false, "")}>
              Continue
            </Button>
          ) : null}
          {has("redo") ? (
            <Button size="small" disabled={sending.off} onClick={() => setAsked("note")}>
              Redo with a note
            </Button>
          ) : null}
          {has("end") ? (
            <Button look="quiet" size="small" onClick={() => setAsked("end")}>
              End the run
            </Button>
          ) : null}
        </>
      )}
      {sending.problem ? <ProblemNote problem={sending.problem} /> : null}
    </div>
  );
}

/** Why a run stands still, what the failed command printed, and the buttons that let it go on. */
export function TroubleNote({ run, pause }: { readonly run: RunView; readonly pause: Pause }) {
  const stopped = pause.why === "youStopped";
  const Icon = stopped ? PauseIcon : TriangleAlertIcon;
  return (
    <section
      aria-label="Why the run is paused"
      className={`flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border px-3 py-2 ${stopped ? "border-warning/48 bg-warning/8" : "border-error/48 bg-error-surface"}`}
    >
      <p className="flex min-w-64 flex-1 gap-2 text-sm font-medium">
        <Icon
          aria-hidden
          className={`mt-0.5 size-4 shrink-0 ${stopped ? "text-warning" : "text-error"}`}
        />
        <span>Paused. {pause.text}</span>
      </p>
      <Actions run={run} pause={pause} />
      {pause.output === null ? null : (
        <details className="w-full text-xs">
          <summary className="cursor-pointer text-muted-foreground">
            What the command printed
          </summary>
          <pre className="mt-1 max-h-48 overflow-auto rounded-lg border bg-background p-2 font-mono whitespace-pre-wrap">
            {pause.output}
          </pre>
        </details>
      )}
    </section>
  );
}
