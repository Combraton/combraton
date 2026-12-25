import { Button } from "../parts/button.tsx";
import { Dialog } from "../parts/dialog.tsx";
import { Field, fieldLook } from "../parts/field.tsx";
import type { Drawing, DrawingStore, Edits } from "./drawing-store.ts";
import { Notices } from "./notices.tsx";

/** The drawing's own name and what it says about itself. Each letter is saved like any other edit. */
export function DrawingWords({
  drawing,
  edits,
  onClose,
}: {
  readonly drawing: Drawing;
  readonly edits: Edits & { readonly store: DrawingStore };
  readonly onClose: () => void;
}) {
  const type = (field: "name" | "summary", text: string) =>
    edits.store.change((now) => ({ ...now, workflow: { ...now.workflow, [field]: text } }), {
      key: `drawing ${field}`,
    });
  return (
    <Dialog title="Change the name and the summary" onClose={onClose}>
      <Field label="Name of the drawing">
        <input
          value={drawing.workflow.name}
          onChange={(event) => type("name", event.target.value)}
          className={fieldLook}
        />
      </Field>
      <Field label="Summary">
        <textarea
          rows={2}
          value={drawing.workflow.summary}
          onChange={(event) => type("summary", event.target.value)}
          className={`${fieldLook} field-sizing-content max-h-40`}
        />
      </Field>
      {/* The strip says it too, but stands behind this window. */}
      <Notices edits={edits} />
      <div className="flex justify-end">
        <Button onClick={onClose}>Close</Button>
      </div>
    </Dialog>
  );
}
