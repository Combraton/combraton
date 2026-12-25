import { longestDrawingRules } from "@combraton/drawing";
import type { CallError } from "@combraton/drawing/views";
import { useCallback, useEffect, useState } from "react";

import { useCalls } from "../calls.ts";
import { useHost } from "../host.ts";
import { asCallError } from "../problems.ts";
import { Button, ProblemNote } from "../parts/index.ts";
import { KeptUnsaved } from "../parts/kept-unsaved.ts";
import { PageColumn, PageTop, pageCard } from "../parts/page.tsx";
import { fieldLook } from "../parts/field.tsx";
import { useAnswer } from "../use-answer.ts";

// Text that was typed and not saved yet, by project, so that a look elsewhere loses nothing.
const drafts = new KeptUnsaved<string>();

const placeIn = (project: string) =>
  project ? `The drawing rules of ${project}` : "The drawing rules";

interface Sent {
  readonly saving: boolean;
  readonly done: boolean;
  readonly problem: CallError | null;
}

// Saves one text at a time, so that an earlier answer can never come after a later one.
function useSaveRules(projectId: string, place: string) {
  const { saveDrawingRules } = useCalls();
  const [state, setState] = useState<Sent>({ saving: false, done: false, problem: null });
  const save = async (text: string, onSaved: () => void) => {
    setState({ saving: true, done: false, problem: null });
    try {
      await drafts.save(projectId, place, () => saveDrawingRules({ projectId, text }));
      // What was typed meanwhile is not saved yet, so it stays.
      if (drafts.get(projectId) === text) drafts.delete(projectId);
      onSaved();
      setState({ saving: false, done: true, problem: null });
    } catch (error) {
      setState({ saving: false, done: false, problem: asCallError(error) });
    }
  };
  return { ...state, save };
}

// What is wrong, the button, and whether the text is saved.
function SaveRow({
  text,
  unsaved,
  sending,
  onSave,
}: {
  readonly text: string;
  readonly unsaved: boolean;
  readonly sending: Sent;
  readonly onSave: () => void;
}) {
  const { saving, done, problem } = sending;
  const tooLong = text.length > longestDrawingRules;
  const word = saving ? "Saving…" : unsaved ? "Not saved yet." : done ? "Saved." : null;
  return (
    <>
      {tooLong ? (
        <p className="text-sm text-destructive-foreground">
          That is {text.length} letters. It can be at most {longestDrawingRules}.
        </p>
      ) : null}
      {problem ? <ProblemNote problem={problem} /> : null}
      <div className="flex items-center gap-3">
        <Button look="main" disabled={!unsaved || tooLong || saving} onClick={onSave}>
          Save
        </Button>
        <p role="status" className="text-sm text-muted-foreground">
          {word}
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
  const place = placeIn(useHost().projectName(projectId));
  const sending = useSaveRules(projectId, place);
  const unsaved = text !== saved;
  useEffect(() => {
    if (!unsaved && !sending.saving) drafts.delete(projectId);
  }, [unsaved, sending.saving, projectId]);
  const type = (next: string) => {
    drafts.set(projectId, next, place);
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
        text={text}
        unsaved={unsaved}
        sending={sending}
        onSave={() => void sending.save(text, () => setSaved(text))}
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
  const ask = useCallback(async () => {
    await drafts.saved(projectId);
    return getProject({ projectId });
  }, [getProject, projectId]);
  const { value, problem } = useAnswer(ask, String(changes));
  if (problem) return <Failed problem={problem} onAgain={onAgain} />;
  if (value === null) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Loading your rules…
      </p>
    );
  }
  return (
    <div className={`max-w-2xl ${pageCard}`}>
      <RulesEditor key={projectId} projectId={projectId} rules={value.drawingRules} />
    </div>
  );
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
    <PageColumn>
      <PageTop
        title="Drawing rules"
        sentence="What you write here goes to every agent that draws a workflow in this project."
      />
      <Loaded
        projectId={projectId}
        changes={changes}
        onAgain={() => setChanges((now) => now + 1)}
      />
    </PageColumn>
  );
}
