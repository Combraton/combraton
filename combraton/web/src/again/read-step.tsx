// A step of a copy that nobody has read or changed since: its words stand there as text, in place of the
// field, because only there they are in sight as a whole.
import { CheckIcon, TriangleAlertIcon } from "lucide-react";
import { type ReactNode, useState } from "react";

import { Button } from "../parts/button.tsx";
import { fieldName } from "../parts/field.tsx";
import { forOldGoal, useCopied } from "./copied.tsx";

// The field that takes the place of the words gets the keyboard.
const takeKeyboard = (place: HTMLElement | null) => place?.querySelector("textarea")?.focus();

const titles = ["What it is told", "What it hands on"];

/** The words to read with the way to the next step, or `field`, where they can be changed. */
export function ReadOrChange({
  stepId,
  field,
}: {
  readonly stepId: string;
  readonly field: ReactNode;
}) {
  const { words, unread, open } = useCopied();
  const isUnread = unread.includes(stepId);
  // What was read stays there until the person goes on.
  const [isOld, setOld] = useState(isUnread);
  if (isUnread && !isOld) setOld(true);
  const [isField, setField] = useState(false);
  const own = words.filter((one) => one.stepId === stepId);
  if (isField) {
    return (
      <div ref={takeKeyboard} className="contents">
        {field}
      </div>
    );
  }
  if (!isOld || own.length === 0) return field;
  const next = unread.find((one) => one !== stepId);
  const [Sign, look] = isUnread
    ? [TriangleAlertIcon, "text-warning-foreground"]
    : [CheckIcon, "text-muted-foreground"];
  return (
    <section className="flex flex-col gap-3 rounded-xl border bg-card px-3.5 py-3">
      <p role="status" className="flex items-center gap-2 text-[0.8125rem] font-semibold">
        <Sign aria-hidden className={`size-4 shrink-0 ${look}`} />
        {isUnread ? forOldGoal : "You have read it"}
      </p>
      {own.map(({ text }, at) => (
        <div key={titles[at]} className="flex flex-col gap-1">
          <h3 className={fieldName}>{titles[at]}</h3>
          <p data-words={stepId} className="text-sm whitespace-pre-wrap wrap-anywhere text-soft">
            {text}
          </p>
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => setField(true)}>Change it</Button>
        {next === undefined ? null : <Button onClick={() => open(next)}>Next step</Button>}
      </div>
    </section>
  );
}
