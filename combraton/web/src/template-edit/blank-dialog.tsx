import type { Workflow } from "@combraton/drawing";
import { useEffect, useRef, useState } from "react";

import type { Drawing } from "../edit/drawing-store.ts";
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
import type { TemplateStore } from "./template-store.ts";

interface BlankProps {
  readonly drawing: Drawing;
  readonly store: TemplateStore;
  readonly blankId: string;
}

// The name of a blank in the steps. It changes there too, and only when the whole new one is typed:
// half of it could be the name of another blank.
function useKey({ drawing, store, blankId }: BlankProps, onChange: (key: string) => void) {
  const [typed, setTyped] = useState(blankId);
  const input = useRef<HTMLInputElement>(null);
  const next = typed.trim();
  const problem = whyNotKey(drawing.workflow, blankId, next);
  useEffect(() => () => store.typeHalf(false), [store]);
  const type = (text: string) => {
    setTyped(text);
    store.typeHalf(text.trim() !== blankId);
  };
  // Gives `false` where it cannot be taken.
  const take = () => {
    if (problem !== null) return false;
    store.typeHalf(false);
    if (next !== blankId) onChange(next);
    return true;
  };
  // Then the keyboard goes to it, so that it is not dropped without a word.
  const finish = () => {
    if (take()) return true;
    input.current?.focus();
    return false;
  };
  return { typed, input, problem, type, take, finish };
}

function KeyField({
  drawing: { workflow },
  blankId,
  changes: { typed, input, problem, type, take },
}: Omit<BlankProps, "store"> & { readonly changes: ReturnType<typeof useKey> }) {
  return (
    <>
      <Field label="Key">
        <input
          ref={input}
          value={typed}
          spellCheck={false}
          aria-invalid={problem !== null}
          onChange={(event) => type(event.target.value)}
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
      {problem === null ? null : (
        <div className="-mt-2">
          <Button size="small" onClick={() => type(blankId)}>
            Keep {written(blankId)}
          </Button>
        </div>
      )}
    </>
  );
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

function WordsField({
  label,
  name,
  onType,
  ...input
}: {
  readonly label: string;
  readonly name: "ask" | "example";
  readonly value: string;
  readonly autoFocus?: boolean;
  readonly onType: (name: "ask" | "example", text: string) => void;
  readonly onBlur: () => void;
}) {
  return (
    <Field label={label}>
      <input
        {...input}
        placeholder={name === "ask" ? "For example: What should be built?" : undefined}
        onChange={(event) => onType(name, event.target.value)}
        className={fieldLook}
      />
    </Field>
  );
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
  const key = useKey(props, (next) => {
    rename(next);
    onRenamed(next);
  });
  const blank = drawing.workflow.blanks.find(({ id }) => id === blankId);
  if (!blank) return null;
  const close = () => {
    if (key.finish()) onClose();
  };
  const onRemove = () => {
    remove();
    onClose();
  };
  const words = { onType: type, onBlur: store.leaveField };
  return (
    <Dialog title="What it asks each time" onClose={close}>
      <p className="text-sm text-muted-foreground">Every blank has to be answered each time.</p>
      <WordsField label="Question" name="ask" value={blank.ask} autoFocus {...words} />
      <KeyField drawing={drawing} blankId={blankId} changes={key} />
      <WordsField label="Example of an answer" name="example" value={blank.example} {...words} />
      <Remove
        stands={isUsed(drawing.workflow, blankId) ? blank.example.trim() : ""}
        onRemove={onRemove}
      />
      <div className="flex justify-end">
        <Button look="main" onClick={close}>
          Done
        </Button>
      </div>
    </Dialog>
  );
}
