import type { Workflow } from "@combraton/drawing";
import { useLayoutEffect, useState } from "react";

import { filled } from "../drawing/words.ts";
import { CommandBox } from "./command-box.tsx";

// A card does not show blanks, line breaks, tabs and long gaps, however much room it has.
const plain = (command: string) => !/\{\{|\n|\t|\s{2}/.test(command);

/**
 * Whether the card of a step shows this command as it will run, to its end, as it is on the screen
 * now. Two lines that a card shows as one are another command, so such a card shows nothing whole.
 */
export function isWholeOnCard(stepId: string, command: string) {
  if (!plain(command)) return false;
  const lines = document.querySelectorAll(`[data-command-line="${CSS.escape(stepId)}"]`);
  return lines.length > 0 && [...lines].every((line) => line.scrollHeight <= line.clientHeight + 1);
}

// The steps whose cards show the whole command, measured again when a card changes its size.
function useWholeOnCards(checks: readonly { readonly id: string; readonly command: string }[]) {
  const [whole, setWhole] = useState("");
  useLayoutEffect(() => {
    const shown = () => checks.filter(({ id, command }) => isWholeOnCard(id, command));
    const measure = () => setWhole(JSON.stringify(shown().map(({ id }) => id)));
    const sizes = new ResizeObserver(measure);
    for (const line of document.querySelectorAll("[data-command-line]")) sizes.observe(line);
    measure();
    return () => sizes.disconnect();
  });
  return new Set<string>(whole === "" ? [] : JSON.parse(whole));
}

/**
 * Every command of a drawing, whole, with the answers in it. A command runs on the person's computer,
 * so nothing of it is ever cut, and an empty blank shows its question.
 */
export function CommandList({
  workflow,
  values,
  title = "Commands it runs on your computer",
  unseenOnly = false,
}: {
  readonly workflow: Workflow;
  readonly values: Readonly<Record<string, string>>;
  readonly title?: string;
  /** Leaves out what stands whole on its card already. */
  readonly unseenOnly?: boolean;
}) {
  const fill = (text: string) => filled(text, workflow, values);
  const all = workflow.steps.filter((step) => step.kind === "check");
  const whole = useWholeOnCards(unseenOnly ? all : []);
  const checks = all.filter(({ id }) => !whole.has(id));
  if (checks.length === 0) return null;
  return (
    <section className="flex flex-col gap-1">
      <h3 className="text-xs font-semibold text-muted-foreground">{title}</h3>
      <ul className="flex flex-col gap-1.5">
        {checks.map((step) => (
          <li key={step.id} data-command={step.id} className="flex flex-col gap-0.5 text-xs">
            <span>{fill(step.name)}</span>
            <CommandBox>{fill(step.command)}</CommandBox>
          </li>
        ))}
      </ul>
    </section>
  );
}
