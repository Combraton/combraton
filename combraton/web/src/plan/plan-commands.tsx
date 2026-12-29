// Every command of the workflow. It runs on the person's computer, so all of it can be read here.
import type { Workflow } from "@combraton/drawing";
import type { WorkView } from "@combraton/drawing/views";
import { ChevronDownIcon, ChevronRightIcon } from "lucide-react";

import { CommandsToRead, useOpenedCommands } from "../bars/commands-to-read.tsx";
import { filled } from "../drawing/words.ts";
import { CommandBox } from "../parts/command-box.tsx";
import { PlanPart } from "./plan-part.tsx";

function CommandRow({
  stepId,
  name,
  command,
}: {
  readonly stepId: string;
  readonly name: string;
  readonly command: string;
}) {
  const { opened, onOpened } = useOpenedCommands();
  const isOpen = opened.has(stepId);
  const Chevron = isOpen ? ChevronDownIcon : ChevronRightIcon;
  if (command.trim() === "") {
    return (
      <li className="py-1.5 ps-5.5 text-[0.8125rem]">
        <span className="font-semibold">{name}</span>{" "}
        <span className="text-muted-foreground">It has no command yet.</span>
      </li>
    );
  }
  return (
    // Only an opened one is marked as a place where its command can be read.
    <li data-command={isOpen ? stepId : undefined} className="flex flex-col py-1.5">
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => onOpened(stepId, !isOpen)}
        className="flex min-w-0 cursor-pointer items-center gap-2 rounded-sm text-start text-[0.8125rem] outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Chevron aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
        <span className={`font-semibold wrap-anywhere ${isOpen ? "" : "max-w-1/2 shrink-0"}`}>
          {name}
        </span>
        {isOpen ? null : (
          <span className="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground">
            {command}
          </span>
        )}
      </button>
      {isOpen ? (
        <div className="flex flex-col pt-1.75 ps-5.5">
          <CommandBox>{command}</CommandBox>
        </div>
      ) : null}
    </li>
  );
}

/** The commands, each on one line that opens. Where the bar lies under the panel, the way to read them. */
export function PlanCommands({
  workflow,
  values,
}: {
  readonly workflow: Workflow;
  readonly values: WorkView["values"];
}) {
  const fill = (text: string) => filled(text, workflow, values);
  const checks = workflow.steps.filter((step) => step.kind === "check");
  if (checks.length === 0) return null;
  const title =
    checks.length === 1
      ? "1 command that runs on your computer"
      : `${checks.length} commands that run on your computer`;
  return (
    <PlanPart
      name="commands"
      title={title}
      action={
        <div className="empty:hidden @min-beside/work:hidden">
          <CommandsToRead />
        </div>
      }
    >
      <ul>
        {checks.map(({ id, name, command }) => (
          <CommandRow key={id} stepId={id} name={fill(name)} command={fill(command)} />
        ))}
      </ul>
    </PlanPart>
  );
}
