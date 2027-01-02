// Everything that a schedule would run or use, whole. The person says yes to it once, and later it runs
// without them, so nothing here is cut or folded away.
import type { AgreedTo, WorkView } from "@combraton/drawing/views";
import { TriangleAlertIcon } from "lucide-react";
import type { ReactNode } from "react";

import type { Command } from "../bars/read-commands.ts";
import { filled } from "../drawing/words.ts";
import { CommandBox } from "../parts/command-box.tsx";
import { mayHoldSecrets } from "../setup/secret.ts";
import { commandKey, type Difference, differenceOf, filesText } from "./agreement.ts";
import type { ToAgree } from "./use-to-agree.ts";
import { Part } from "./when-fields.tsx";

const note = "text-[0.8125rem] leading-4.5 text-muted-foreground";

// Stands beside a text that is not what it was before.
function Changed({ of, name }: { readonly of: Difference; readonly name: string }) {
  const how = of.changed.get(name);
  if (how === undefined) return null;
  return (
    <span className="ms-1.5 rounded-full bg-warning/16 px-1.75 text-xs font-semibold text-warning-foreground">
      {how === "new" ? "New" : "Changed"}
    </span>
  );
}

// One text that is to be read, under what it is. `use-make-schedule.ts` finds it by its name.
const ToRead = ({
  title,
  name,
  of,
  stepId,
  children,
}: {
  readonly title: string;
  readonly name: string;
  readonly of: Difference;
  readonly stepId?: string | undefined;
  readonly children: ReactNode;
}) => (
  <li data-agreed={name} data-command={stepId} className="flex flex-col gap-1">
    <p className={note}>
      {title}
      <Changed {...{ of, name }} />
    </p>
    {children}
  </li>
);

const Gone = ({ commands }: { readonly commands: readonly string[] }) => (
  <div className={note}>
    <p>
      {commands.length === 1 ? "This one does not run any more:" : "These do not run any more:"}
    </p>
    <ul>
      {[...new Set(commands)].map((command) => (
        <li key={command} className="font-mono text-xs line-through wrap-anywhere">
          {command}
        </li>
      ))}
    </ul>
  </div>
);

function Commands({
  work,
  agree,
  of,
}: {
  readonly work: WorkView;
  readonly agree: AgreedTo;
  readonly of: Difference;
}) {
  const { commands } = agree;
  const nameOf = (stepId: string | null) => {
    if (stepId === null) return "Before the first step, to get the new folder ready";
    const step = work.workflow?.steps.find(({ id }) => id === stepId);
    return step && work.workflow ? filled(step.name, work.workflow, work.values) : "A check";
  };
  const title =
    commands.length === 1
      ? "Command it runs on your computer"
      : "Commands it runs on your computer";
  return (
    <Part title={title}>
      {commands.length === 0 ? (
        <p className={note}>No step of it is a command.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {commands.map(({ stepId, command }) => (
            <ToRead
              key={commandKey(stepId)}
              title={nameOf(stepId)}
              name={commandKey(stepId)}
              stepId={stepId ?? undefined}
              of={of}
            >
              <CommandBox>{command}</CommandBox>
            </ToRead>
          ))}
        </ul>
      )}
      {of.gone.length > 0 ? <Gone commands={of.gone} /> : null}
      <p className={note}>
        You read it once, now. If the drawing, its goal or anything else that stands here changes,
        the schedule pauses itself.
      </p>
    </Part>
  );
}

function Uses({ agree, of }: { readonly agree: AgreedTo; readonly of: Difference }) {
  const { goal = "", folder, copyFiles } = agree;
  return (
    <Part title="What it works with">
      <ul className="flex flex-col gap-2">
        {goal.trim() === "" ? null : (
          <ToRead title="The goal that its agents get" name="goal" of={of}>
            <p
              data-words
              tabIndex={-1}
              className="rounded-lg border bg-card px-2 py-1.5 text-[0.8125rem] wrap-anywhere whitespace-pre-wrap outline-none focus:ring-2 focus:ring-ring focus:ring-inset"
            >
              {goal}
            </p>
          </ToRead>
        )}
        <ToRead title="Each run gets its own new copy of this folder" name="folder" of={of}>
          <CommandBox>{folder}</CommandBox>
        </ToRead>
        {copyFiles.length === 0 ? null : (
          <ToRead title="Files that git ignores, copied into it too" name="files" of={of}>
            <CommandBox>{filesText(agree)}</CommandBox>
            {copyFiles.some(mayHoldSecrets) ? (
              <p className="text-[0.8125rem] text-warning-foreground">
                {copyFiles.length === 1 ? "It" : "Some"} may hold passwords or keys.
              </p>
            ) : null}
          </ToRead>
        )}
      </ul>
    </Part>
  );
}

// A named model is part of the drawing. The usual one is not, and it can be another one by then.
const usesUsualModel = ({ workflow, startedFromChat }: WorkView) =>
  workflow?.steps.some(
    (step) => "agent" in step && step.model === undefined && step.id !== startedFromChat?.stepId,
  ) ?? false;

// Lines that say what is not the same. They count as texts to read, or a yes could be given to something
// that nobody noticed: a new agent is no command.
function NewLines({
  title,
  lines,
}: {
  readonly title?: string;
  readonly lines: readonly Command[];
}) {
  if (lines.length === 0) return null;
  return (
    <section
      aria-label={title}
      className="flex flex-col gap-1 rounded-lg border border-warning bg-warning/10 px-3 py-2 text-[0.8125rem]"
    >
      {title === undefined ? null : <h3 className="font-semibold">{title}</h3>}
      <ul className="flex flex-col gap-1">
        {lines.map(({ stepId, text }) => (
          <li key={stepId} data-agreed={stepId} className="flex gap-2">
            <TriangleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />
            <p
              data-words
              tabIndex={-1}
              className="min-w-0 rounded-sm wrap-anywhere whitespace-pre-wrap outline-none focus:ring-2 focus:ring-ring"
            >
              {text}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * All that the person says yes to, once the server has said it. Each text is marked, so that the page
 * knows when it was read.
 */
export function AgreedParts({
  work,
  state: { shown, before, news },
}: {
  readonly work: WorkView;
  readonly state: Pick<ToAgree, "shown" | "before" | "news">;
}) {
  if (shown === null || before === null || news === null) return null;
  const { agree } = shown;
  const of = differenceOf(before, agree);
  return (
    <>
      <NewLines lines={news.alone} />
      <NewLines title="Different since your last yes" lines={news.sinceYes} />
      <Commands {...{ work, agree, of }} />
      <Uses {...{ agree, of }} />
      {usesUsualModel(work) ? (
        <p className={note}>
          A step without a model of its own takes the usual model of that moment.
        </p>
      ) : null}
    </>
  );
}
