// The commands that the new run starts on the person's computer. One that was read in this window is
// folded up. Every other one stands open, and what is new in it since the last run stands out.
import type { RunView, WorkView } from "@combraton/drawing/views";
import { CheckIcon, TriangleAlertIcon } from "lucide-react";
import { type ReactNode, useState } from "react";

import { useCommandsToRead } from "../bars/commands-to-read.tsx";
import { type Command, commandsOf } from "../bars/read-commands.ts";
import { filled } from "../drawing/words.ts";
import { CommandBox } from "../parts/command-box.tsx";
import { counted } from "../receipt/words.ts";
import { stepName } from "../work/reading.ts";
import { changedWords } from "./changed-words.ts";

/** A command with the one that the same step had in the last run, or `null` where it had none. */
interface Now extends Command {
  readonly name: string;
  readonly old: string | null;
}

const isSame = ({ text, old }: Now) => text === old;

function CommandRow({ command }: { readonly command: Now }) {
  const { stepId, name, text, old } = command;
  const { unread } = useCommandsToRead();
  const isChanged = old !== null && !isSame(command);
  return (
    <li className="flex flex-col gap-1.5 px-3 py-2.5">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <span className="min-w-0 flex-1 font-semibold wrap-anywhere">{name}</span>
        {unread.includes(stepId) ? null : (
          <span className="flex items-center gap-1 text-xs text-muted-foreground">
            <CheckIcon aria-hidden className="size-3" />
            Read
          </span>
        )}
      </div>
      {isChanged ? (
        <div className="grid grid-cols-[3.25rem_minmax(0,1fr)] items-baseline">
          <span className="text-muted-foreground">Before</span>
          <div className="flex flex-col">
            <CommandBox bold={changedWords(old, text)}>{old}</CommandBox>
          </div>
        </div>
      ) : null}
      <div className={isChanged ? "grid grid-cols-[3.25rem_minmax(0,1fr)] items-baseline" : ""}>
        {isChanged ? <span className="text-muted-foreground">Now</span> : null}
        {/* Only what will run is marked as a place where it can be read. */}
        <div data-command={stepId} className="flex flex-col">
          {isChanged ? (
            <CommandBox bold={changedWords(text, old)}>{text}</CommandBox>
          ) : (
            <CommandBox>{text}</CommandBox>
          )}
        </div>
      </div>
    </li>
  );
}

const Rows = ({ commands }: { readonly commands: readonly Now[] }) => (
  <ul className="flex flex-col divide-y">
    {commands.map((command) => (
      <CommandRow key={command.stepId} command={command} />
    ))}
  </ul>
);

const Box = ({
  title,
  text,
  sign = null,
  action = null,
  isWarning = false,
  children,
}: {
  readonly title: string;
  readonly text: string;
  readonly sign?: ReactNode;
  readonly action?: ReactNode;
  readonly isWarning?: boolean;
  readonly children: ReactNode;
}) => (
  <div
    className={`overflow-hidden rounded-xl border bg-card text-[0.8125rem] ${isWarning ? "border-warning" : "border-input"}`}
  >
    <div className={`flex gap-2.5 px-3 py-2.5 ${isWarning ? "bg-warning-surface" : ""}`}>
      {sign}
      <div className="min-w-0 flex-1">
        <p className="text-[0.84375rem] font-semibold">{title}</p>
        <p className="text-muted-foreground">{text}</p>
      </div>
      {action}
    </div>
    {children}
  </div>
);

function changedTitle(commands: readonly Now[], lastRun: string): string {
  const count = counted(commands.length, "command");
  const verb = commands.length === 1 ? "is" : "are";
  const isNew = commands.map(({ old }) => old === null);
  if (isNew.every(Boolean)) return `${count} ${verb} new since ${lastRun}.`;
  const either = isNew.some(Boolean) ? "new or " : "";
  return `${count} ${verb} ${either}not the same as in ${lastRun}.`;
}

const sameWords = (commands: readonly Now[], lastRun: string): string =>
  commands.every(isSame)
    ? `${commands.length === 1 ? "It is" : "They are"} the same as in ${lastRun}.`
    : `Not ${commands.length === 1 ? "" : "all "}the same as in ${lastRun}.`;

function AlreadyRead({ commands, lastRun }: GroupProps) {
  const [isOpen, setOpen] = useState(false);
  const it = commands.length === 1 ? "it" : "them";
  return (
    <Box
      title={`${counted(commands.length, "command")}. You have read ${it}.`}
      text={sameWords(commands, lastRun)}
      sign={<CheckIcon aria-hidden className="mt-0.5 size-4 shrink-0" />}
      action={
        <button
          type="button"
          aria-expanded={isOpen}
          onClick={() => setOpen(!isOpen)}
          className="shrink-0 cursor-pointer self-start rounded-sm font-semibold text-soft underline decoration-line-strong underline-offset-3 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          {isOpen ? "Hide" : "Show"} {it}
        </button>
      }
    >
      {isOpen ? <Rows commands={commands} /> : null}
    </Box>
  );
}

interface GroupProps {
  readonly commands: readonly Now[];
  /** "run 4", or "the last run" while its number is not known. */
  readonly lastRun: string;
}

function Groups({ commands, lastRun }: GroupProps) {
  const { unread } = useCommandsToRead();
  // As it was when the person came here. What is read meanwhile does not fold up under their eyes.
  const [wasUnread] = useState(unread);
  const read = commands.filter(({ stepId }) => !wasUnread.includes(stepId));
  const left = commands.filter(({ stepId }) => wasUnread.includes(stepId));
  const [same, changed] = [left.filter(isSame), left.filter((one) => !isSame(one))];
  const readFirst = (count: number) =>
    `Read ${count === 1 ? "it" : "them"} before you run ${count === 1 ? "it" : "them"}.`;
  return (
    <>
      {changed.length > 0 ? (
        <Box
          title={changedTitle(changed, lastRun)}
          text={readFirst(changed.length)}
          sign={
            <TriangleAlertIcon
              aria-hidden
              className="mt-0.5 size-4 shrink-0 text-warning-foreground"
            />
          }
          isWarning
        >
          <Rows commands={changed} />
        </Box>
      ) : null}
      {same.length > 0 ? (
        <Box
          title={`${counted(same.length, "command")}. ${readFirst(same.length)}`}
          text={sameWords(same, lastRun)}
        >
          <Rows commands={same} />
        </Box>
      ) : null}
      {read.length > 0 ? <AlreadyRead commands={read} lastRun={lastRun} /> : null}
    </>
  );
}

/**
 * The commands of the drawing as it will run, or only those of `steps`. `run` is the run before, to
 * compare them with.
 */
export function CommandsOfNow({
  work,
  run,
  steps,
  lastRun,
}: Pick<GroupProps, "lastRun"> & {
  readonly work: WorkView;
  readonly run: RunView;
  readonly steps: ReadonlySet<string> | undefined;
}) {
  const { workflow, values } = work;
  if (workflow === null) return null;
  const old = new Map(commandsOf(run.workflow, {}).map(({ stepId, text }) => [stepId, text]));
  const commands = commandsOf(workflow, values, steps).map((command) => ({
    ...command,
    name: filled(stepName(workflow, command.stepId), workflow, values),
    old: old.get(command.stepId) ?? null,
  }));
  if (commands.length === 0) return <p className="text-[0.8125rem]">It runs no command.</p>;
  // Another command is another question.
  return <Groups key={JSON.stringify(commands)} {...{ commands, lastRun }} />;
}
