// The person's own text for every agent that draws in a project.
import { longestDrawingRules } from "@combraton/drawing";
import type { CallError } from "@combraton/drawing/views";
import { useEffect, useState } from "react";

import { useCalls } from "../calls.ts";
import { useHost } from "../host.ts";
import { asCallError } from "../problems.ts";
import { Button, ProblemNote } from "../parts/index.ts";
import { KeptUnsaved } from "../parts/kept-unsaved.ts";
import { fieldLook } from "../parts/field.tsx";
import { savedAsTyped } from "../work/keeps-words.ts";

// Text that was typed and not saved yet, by project, so that a look elsewhere loses nothing.
const drafts = new KeptUnsaved<string>();

const placeIn = (project: string) =>
  project ? `Your rules for drawing in ${project}` : "Your rules for drawing";

/** Waits for a save of the rules that is on its way. */
export const rulesSaved = (projectId: string) => drafts.saved(projectId);

// Two rules of the kind that help. They go away with the first letter.
const example = `For example:
Every change is reviewed by an agent that did not make it.
Ask me before anything is published or deleted.`;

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
          Save rules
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
  headingId,
}: {
  readonly projectId: string;
  readonly rules: string;
  /** The heading above it, which names it. */
  readonly headingId: string;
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
      <textarea
        rows={3}
        aria-labelledby={headingId}
        placeholder={example}
        value={text}
        onChange={(event) => type(event.target.value)}
        {...(unsaved ? {} : savedAsTyped)}
        className={`${fieldLook} field-sizing-content max-h-96 min-h-19.5`}
      />
      <SaveRow
        text={text}
        unsaved={unsaved}
        sending={sending}
        onSave={() => void sending.save(text, () => setSaved(text))}
      />
    </div>
  );
}
