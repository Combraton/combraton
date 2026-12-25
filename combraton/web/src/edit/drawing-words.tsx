import type { ReactNode } from "react";

import { Button } from "../parts/button.tsx";
import { Dialog } from "../parts/dialog.tsx";
import { Field, fieldLook } from "../parts/field.tsx";
import type { Drawing } from "./drawing-store.ts";
import type { Changes } from "./store-state.ts";

/** The drawing's own name and what it says about itself. Each letter is saved like any other edit. */
export function DrawingWords({
  drawing,
  store,
  notices,
  onClose,
}: {
  readonly drawing: Drawing;
  readonly store: Changes;
  /** What the strip says about saving, which stands behind this window. */
  readonly notices: ReactNode;
  readonly onClose: () => void;
}) {
  const type = (field: "name" | "summary", text: string) =>
    store.change((now) => ({ ...now, workflow: { ...now.workflow, [field]: text } }), {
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
      {notices}
      <div className="flex justify-end">
        <Button onClick={onClose}>Close</Button>
      </div>
    </Dialog>
  );
}
