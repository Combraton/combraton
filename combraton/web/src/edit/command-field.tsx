// The command of a check: the field where it is typed, and what of it runs where the field does not say it.
import type { Step } from "@combraton/drawing";
import { useId, useLayoutEffect, useRef, useState } from "react";

import { showsAll } from "../bars/typed-text.ts";
import { filled } from "../drawing/words.ts";
import { CommandBox } from "../parts/command-box.tsx";
import { Field, fieldLook } from "../parts/field.tsx";
import type { Drawing } from "./drawing-store.ts";
import type { Changes } from "./store-state.ts";
import { useTextOfStep } from "./use-text-of-step.ts";

// Whether the field shows all that is in it, with no line broken. Measured again after each letter and when its size changes.
function useShowsAll() {
  const field = useRef<HTMLTextAreaElement>(null);
  const [isWhole, setWhole] = useState(true);
  useLayoutEffect(() => {
    const { current: element } = field;
    if (!element) return undefined;
    const measure = () => setWhole(showsAll(element));
    const sizes = new ResizeObserver(measure);
    sizes.observe(element);
    measure();
    return () => sizes.disconnect();
  });
  return { field, isWhole };
}

// What Run starts, or `null` where the field says it already. Without any answer nothing is filled in.
function saidBelow(command: string, whole: string, { values }: Drawing, isWhole: boolean) {
  if (whole.trim() === "") return null;
  if (whole === command) return isWhole ? null : "This runs";
  return Object.keys(values).length > 0 ? "With your answers it runs" : null;
}

/** The command of a check. It counts as read for Run in the field, or below it where that has more. */
export function CommandField({
  step,
  drawing,
  store,
}: {
  readonly step: Extract<Step, { kind: "check" }>;
  readonly drawing: Drawing;
  readonly store: Changes;
}) {
  const type = useTextOfStep(store, step.id);
  const about = useId();
  const { field, isWhole } = useShowsAll();
  const whole = filled(step.command, drawing.workflow, drawing.values);
  const below = saidBelow(step.command, whole, drawing, isWhole);
  return (
    <>
      <div data-typed data-command={below === null ? step.id : undefined} className="contents">
        <Field label="Command that must pass">
          <textarea
            ref={field}
            aria-describedby={about}
            // For a browser that does not make a field as high as its text.
            rows={step.command.split("\n").length}
            value={step.command}
            spellCheck={false}
            onChange={(event) => {
              const command = event.target.value;
              type("command", (now) => (now.kind === "check" ? { ...now, command } : now));
            }}
            className={`${fieldLook} max-h-64 field-sizing-content font-mono text-xs`}
          />
        </Field>
      </div>
      <p id={about} className="-mt-2.5 text-xs text-muted-foreground">
        It runs on your computer. It passes only if the command exits with 0. No agent judges it.
      </p>
      {below === null ? null : (
        <div data-typed data-command={step.id} className="flex flex-col gap-1 text-xs">
          <p className="font-semibold">{below}</p>
          <CommandBox>{whole}</CommandBox>
        </div>
      )}
    </>
  );
}
