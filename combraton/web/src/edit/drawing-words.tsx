import { Field, fieldLook } from "../parts/field.tsx";
import type { Drawing, DrawingStore } from "./drawing-store.ts";

/** The drawing's own name and the sentences above it, folded away until somebody wants them. */
export function DrawingWords({
  drawing,
  store,
}: {
  readonly drawing: Drawing;
  readonly store: DrawingStore;
}) {
  const type = (field: "name" | "summary", typed: string) =>
    store.change((now) => ({ ...now, workflow: { ...now.workflow, [field]: typed } }), {
      key: `drawing ${field}`,
      typed,
    });
  return (
    <details className="text-xs open:basis-full">
      <summary className="cursor-pointer text-muted-foreground">
        Change the name and the summary
      </summary>
      <div className="mt-2 flex flex-col gap-2 text-sm">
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
      </div>
    </details>
  );
}
