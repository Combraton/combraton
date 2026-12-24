import type { CallError } from "@combraton/drawing/views";
import { useCallback, useEffect, useState } from "react";

import { useCalls } from "../calls.ts";
import { Button, ProblemNote } from "../parts/index.ts";
import { keepKeyboard } from "../parts/keep-keyboard.ts";
import { fieldLook } from "../parts/field.tsx";
import { useAnswer } from "../use-answer.ts";
import { useSend } from "../use-send.ts";

const LONGEST = 4000;

// Text that was typed and not saved yet, by project, so that a look elsewhere loses nothing.
const drafts = new Map<string, string>();

// Closing the window would lose the text, so the browser asks first.
function useWarnBeforeClose(unsaved: boolean) {
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);
}

// A new one for every change of the text, so that its button comes back on.
function SaveRow({
  projectId,
  text,
  unsaved,
  onSaved,
}: {
  readonly projectId: string;
  readonly text: string;
  readonly unsaved: boolean;
  readonly onSaved: () => void;
}) {
  const { saveDrawingRules } = useCalls();
  const sending = useSend();
  const tooLong = text.length > LONGEST;
  const save = async () => {
    const saved = await sending.send(() => saveDrawingRules({ projectId, text }));
    if (saved) onSaved();
  };
  return (
    <>
      {tooLong ? (
        <p className="text-sm text-destructive-foreground">
          That is {text.length} letters. It can be at most {LONGEST}.
        </p>
      ) : null}
      {sending.problem ? <ProblemNote problem={sending.problem} /> : null}
      <div className="flex items-center gap-3">
        <Button
          look="main"
          disabled={!unsaved || tooLong || sending.off}
          onClick={() => void save()}
        >
          Save
        </Button>
        <p role="status" className="text-sm text-muted-foreground">
          {sending.sent ? "Saved." : unsaved ? "Not saved yet." : null}
        </p>
      </div>
    </>
  );
}

/** The one text field of the rules, starting from what the server holds. */
export function RulesEditor({
  projectId,
  rules,
}: {
  readonly projectId: string;
  readonly rules: string;
}) {
  const [saved, setSaved] = useState(rules);
  const [text, setText] = useState(() => drafts.get(projectId) ?? rules);
  const unsaved = text !== saved;
  useWarnBeforeClose(unsaved);
  const type = (next: string) => {
    if (next === saved) drafts.delete(projectId);
    else drafts.set(projectId, next);
    setText(next);
  };
  return (
    <div className="flex flex-col gap-3">
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Your rules for drawings in this project
        <textarea
          rows={6}
          value={text}
          onChange={(event) => type(event.target.value)}
          className={`${fieldLook} field-sizing-content max-h-96 min-h-36 font-normal`}
        />
      </label>
      <div className="text-sm text-muted-foreground">
        <p>For example:</p>
        <ul className="list-disc ps-5">
          <li>Every change is reviewed by an agent that did not make it.</li>
          <li>Ask me before anything is published or deleted.</li>
        </ul>
      </div>
      <SaveRow
        key={text}
        projectId={projectId}
        text={text}
        unsaved={unsaved}
        onSaved={() => {
          drafts.delete(projectId);
          setSaved(text);
        }}
      />
    </div>
  );
}

function Loaded({
  projectId,
  onAgain,
  changes,
}: {
  readonly projectId: string;
  readonly changes: number;
  readonly onAgain: () => void;
}) {
  const { getProject } = useCalls();
  const ask = useCallback(() => getProject({ projectId }), [getProject, projectId]);
  const { value, problem } = useAnswer(ask, String(changes));
  if (problem) return <Failed problem={problem} onAgain={onAgain} />;
  if (value === null) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Loading your rules…
      </p>
    );
  }
  return <RulesEditor key={projectId} projectId={projectId} rules={value.drawingRules} />;
}

function Failed({
  problem,
  onAgain,
}: {
  readonly problem: CallError;
  readonly onAgain: () => void;
}) {
  return (
    <ProblemNote problem={problem}>
      <Button size="small" onClick={onAgain}>
        Try again
      </Button>
    </ProblemNote>
  );
}

/** The person's own text for every agent that draws in a project. */
export function DrawingRulesPage({ projectId }: { readonly projectId: string }) {
  const [changes, setChanges] = useState(0);
  return (
    <div
      ref={keepKeyboard}
      tabIndex={-1}
      className="mx-auto flex w-full max-w-2xl flex-col gap-4 p-4 outline-none"
    >
      <p className="text-sm text-muted-foreground">
        What you write here goes to every agent that draws a workflow in this project.
      </p>
      <Loaded
        projectId={projectId}
        changes={changes}
        onAgain={() => setChanges((now) => now + 1)}
      />
    </div>
  );
}
