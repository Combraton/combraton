import type { Workflow } from "@combraton/drawing";
import { useState } from "react";

import type { Drawing } from "../edit/drawing-store.ts";
import type { Changes } from "../edit/store-state.ts";
import { Button } from "../parts/button.tsx";
import { Dialog } from "../parts/dialog.tsx";
import { Field, fieldLook } from "../parts/field.tsx";
import {
  describeBlank,
  isUsed,
  removeBlank,
  renameBlank,
  whyNotKey,
  written,
} from "./blank-edits.ts";

// The name of a blank in the steps. It changes there too, and only when the whole new one is typed:
// half of it could be the name of another blank.
function KeyField({
  drawing: { workflow },
  blankId,
  onChange,
}: {
  readonly drawing: Drawing;
  readonly blankId: string;
  readonly onChange: (key: string) => void;
}) {
  const [typed, setTyped] = useState(blankId);
  const next = typed.trim();
  const problem = whyNotKey(workflow, blankId, next);
  const take = () => {
    if (problem === null && next !== blankId) onChange(next);
  };
  return (
    <>
      <Field label="Key">
        <input
          value={typed}
          spellCheck={false}
          aria-invalid={problem !== null}
          onChange={(event) => setTyped(event.target.value)}
          onBlur={take}
          onKeyDown={(event) => event.key === "Enter" && take()}
          className={`${fieldLook} font-mono`}
        />
      </Field>
      <p role={problem ? "alert" : undefined} className="-mt-2.5 text-xs text-muted-foreground">
        {problem ??
          (isUsed(workflow, blankId)
            ? `The steps have ${written(blankId)} where the answer goes.`
            : `Write ${written(blankId)} into a step, where the answer goes.`)}
      </p>
    </>
  );
}

interface BlankProps {
  readonly drawing: Drawing;
  readonly store: Changes;
  readonly blankId: string;
}

// Its question and its example, each letter like any other change.
function useBlankChanges({ store, blankId }: BlankProps) {
  const change = (edit: (workflow: Workflow) => Workflow, say: string, key?: string) =>
    store.change((now) => ({ ...now, workflow: edit(now.workflow) }), {
      say,
      ...(key === undefined ? {} : { key: `blank ${blankId} ${key}` }),
    });
  return {
    type: (field: "ask" | "example", text: string) =>
      change((now) => describeBlank(now, blankId, { [field]: text }), "Changed a blank.", field),
    rename: (next: string) =>
      change((now) => renameBlank(now, blankId, next), "Changed the key of a blank."),
    remove: () => change((now) => removeBlank(now, blankId), "Removed a blank."),
  };
}

function Remove({ stands, onRemove }: { readonly stands: string; readonly onRemove: () => void }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div>
        <Button size="small" look="danger" aria-describedby="what-stays" onClick={onRemove}>
          Remove this blank
        </Button>
      </div>
      <p id="what-stays" className="text-xs text-muted-foreground wrap-anywhere empty:hidden">
        {stands === "" ? null : `Without it, the steps say “${stands}” there.`}
      </p>
    </div>
  );
}

/** One thing that the template asks for each time: the question, its key and an example. */
export function BlankDialog({
  onRenamed,
  onClose,
  ...props
}: BlankProps & {
  readonly onRenamed: (key: string) => void;
  readonly onClose: () => void;
}) {
  const { drawing, store, blankId } = props;
  const { type, rename, remove } = useBlankChanges(props);
  const blank = drawing.workflow.blanks.find(({ id }) => id === blankId);
  if (!blank) return null;
  const onKey = (key: string) => {
    rename(key);
    onRenamed(key);
  };
  const onRemove = () => {
    remove();
    onClose();
  };
  const field = (label: string, name: "ask" | "example", placeholder?: string) => (
    <Field label={label}>
      <input
        autoFocus={name === "ask"}
        value={blank[name]}
        placeholder={placeholder}
        onChange={(event) => type(name, event.target.value)}
        onBlur={store.leaveField}
        className={fieldLook}
      />
    </Field>
  );
  return (
    <Dialog title="What it asks each time" onClose={onClose}>
      {field("Question", "ask", "For example: What should be built?")}
      <KeyField drawing={drawing} blankId={blankId} onChange={onKey} />
      {field("Example of an answer", "example")}
      <Remove
        stands={isUsed(drawing.workflow, blankId) ? blank.example.trim() : ""}
        onRemove={onRemove}
      />
      <div className="flex justify-end">
        <Button look="main" onClick={onClose}>
          Done
        </Button>
      </div>
    </Dialog>
  );
}
