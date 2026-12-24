import type { Workflow } from "@combraton/drawing";

import { filled } from "../drawing/words.ts";
import { CommandBox } from "./command-box.tsx";

// A card has two lines for a command, in which blanks, line breaks and long gaps do not show.
const wholeOnCard = (command: string) => command.length <= 28 && !/\{\{|\n|\t|\s{2}/.test(command);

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
  const checks = workflow.steps
    .filter((step) => step.kind === "check")
    .filter((step) => !(unseenOnly && wholeOnCard(step.command)));
  if (checks.length === 0) return null;
  return (
    <section className="flex flex-col gap-1">
      <h3 className="text-xs font-semibold text-muted-foreground">{title}</h3>
      <ul className="flex flex-col gap-1.5">
        {checks.map((step) => (
          <li key={step.id} className="flex flex-col gap-0.5 text-xs">
            <span>{fill(step.name)}</span>
            <CommandBox>{fill(step.command)}</CommandBox>
          </li>
        ))}
      </ul>
    </section>
  );
}
