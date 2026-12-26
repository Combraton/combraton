import type { CallError } from "@combraton/drawing/views";
import { useId } from "react";

import { Button, Choice, ProblemNote } from "../parts/index.ts";
import type { TypedNote, WrittenNote } from "./kept-notes.ts";
import { kindNames } from "./memory-words.ts";

/** An agent is given at most this much of a note, so a longer one does not reach it whole. */
const mostForAnAgent = 600;

const field =
  "w-full rounded-lg border border-input bg-background px-2.5 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

function TextField({
  text,
  onChange,
}: {
  readonly text: string;
  readonly onChange: (text: string) => void;
}) {
  const id = useId();
  const length = text.trim().length;
  return (
    <div className="flex flex-col gap-1.5 text-sm">
      <label htmlFor={id} className="font-medium">
        What agents should know
      </label>
      <textarea
        id={id}
        autoFocus
        rows={5}
        value={text}
        onChange={(event) => onChange(event.target.value)}
        className={`${field} max-h-72`}
      />
      {length > mostForAnAgent ? (
        <p role="status" className="text-warning-foreground">
          This has {length} characters. Agents are given the first {mostForAnAgent}, so keep only
          what matters.
        </p>
      ) : null}
    </div>
  );
}

function FilesField({
  files,
  onChange,
}: {
  readonly files: string;
  readonly onChange: (files: string) => void;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5 text-sm">
      <label htmlFor={id} className="font-medium">
        Files it is about
      </label>
      <textarea
        id={id}
        aria-describedby={`${id}-help`}
        rows={2}
        value={files}
        placeholder="src/tax.ts"
        onChange={(event) => onChange(event.target.value)}
        className={`${field} font-mono text-xs`}
      />
      <p id={`${id}-help`} className="text-muted-foreground">
        One on each line. When one of them changes, the note is marked. You can leave this empty.
      </p>
    </div>
  );
}

const kinds = (["decision", "finding", "rejected"] as const).map((value) => ({
  value,
  label: kindNames[value],
}));

function KindField({
  kind,
  onChange,
}: Pick<TypedNote, "kind"> & { readonly onChange: (part: Partial<TypedNote>) => void }) {
  return (
    <div className="flex">
      <Choice
        label="What it is"
        value={kind}
        onChange={(next) => onChange({ kind: next })}
        options={kinds}
      />
    </div>
  );
}

/** The fields of a note. A note keeps its kind for good, so `kindIsFixed` leaves the choice out. */
export function NoteForm({
  typed: { kind, text, files },
  onChange,
  kindIsFixed = false,
  sending,
  problem,
  onSave,
  onCancel,
}: {
  readonly typed: TypedNote;
  readonly onChange: (part: Partial<TypedNote>) => void;
  readonly kindIsFixed?: boolean;
  readonly sending: boolean;
  readonly problem: CallError | null;
  readonly onSave: (note: WrittenNote) => void;
  readonly onCancel: () => void;
}) {
  const save = () => {
    const paths = files.split("\n").flatMap((line) => line.trim() || []);
    onSave({ kind, text: text.trim(), files: [...new Set(paths)] });
  };
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      {kindIsFixed ? null : <KindField kind={kind} onChange={onChange} />}
      <TextField text={text} onChange={(next) => onChange({ text: next })} />
      <FilesField files={files} onChange={(next) => onChange({ files: next })} />
      {problem ? <ProblemNote problem={problem} /> : null}
      <div className="flex justify-end gap-2">
        <Button look="quiet" onClick={onCancel}>
          Cancel
        </Button>
        <Button look="main" type="submit" disabled={sending || text.trim() === ""}>
          Save
        </Button>
      </div>
    </form>
  );
}
