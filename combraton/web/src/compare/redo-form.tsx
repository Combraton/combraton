// The form of a new path: what will happen, who does the step this time, and a note.
import type { AgentId, Step } from "@combraton/drawing";
import type { BranchKind, RunView } from "@combraton/drawing/views";
import { use, useId, useState } from "react";

import { useCalls } from "../calls.ts";
import { ProjectContext, useHost } from "../host.ts";
import { agentNames } from "../parts/agent-mark.tsx";
import { Button } from "../parts/button.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { useWarnBeforeClose } from "../parts/warn-before-close.ts";
import { useSend } from "../use-send.ts";

/** The two ways of a new path, by the names on their buttons. */
export const wayNames: Readonly<Record<BranchKind, string>> = {
  branch: "Branch from here",
  redo: "Redo this step",
};

const wayWords: Readonly<Record<BranchKind, string>> = {
  branch: "This step and its result stay. Only the steps after it run again.",
  redo: "The new path starts from the files as they were before this step.",
};

const field =
  "rounded-lg border border-input bg-popover px-2 py-1.5 outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** Who does a step again. */
export interface Who {
  readonly agent: AgentId;
  readonly model: string | null;
}

/** Every agent that is ready, with its usual model and each other one. `null` is "as before". */
export function WhoField({ onChange }: { readonly onChange: (by: Who | null) => void }) {
  const { agents, usualModel } = useHost();
  const projectId = use(ProjectContext);
  const usualOf = (agent: AgentId) => {
    const name = projectId === null ? null : usualModel(projectId, agent);
    return `${agentNames[agent]}, its usual model${name === null ? "" : ` (${name})`}`;
  };
  const id = useId();
  const options = agents.flatMap(({ agent, models }) => [
    { agent, model: null, words: usualOf(agent) },
    ...models.map(({ model, name }) => ({
      agent,
      model,
      words: `${agentNames[agent]}, ${name}`,
    })),
  ]);
  return (
    <>
      <label htmlFor={id} className="font-medium">
        Who does it this time?
      </label>
      <select
        id={id}
        onChange={(event) => {
          const chosen = options.find((one) => one.words === event.target.value);
          onChange(chosen ? { agent: chosen.agent, model: chosen.model } : null);
        }}
        className={field}
      >
        <option value="">The same as before</option>
        {options.map(({ words }) => (
          <option key={words} value={words}>
            {words}
          </option>
        ))}
      </select>
    </>
  );
}

function NoteField({
  value,
  onChange,
}: {
  readonly value: string;
  readonly onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <>
      <label htmlFor={id} className="font-medium">
        What should be different this time?
      </label>
      <textarea
        id={id}
        autoFocus
        rows={3}
        value={value}
        placeholder="You can leave this empty."
        onChange={(event) => onChange(event.target.value)}
        className={`w-full ${field}`}
      />
    </>
  );
}

const whatHappens = (kind: BranchKind) =>
  `${wayWords[kind]} This is a new path in a folder of its own: the first one stays as it is. There is room for one.`;

/** Says what the chosen way does before the click, and starts the new path. */
export function NoteForm({
  run,
  step,
  kind,
  onStarted,
  onCancel,
}: {
  readonly run: RunView;
  readonly step: Step;
  readonly kind: BranchKind;
  readonly onStarted: (runId: string) => void;
  readonly onCancel: () => void;
}) {
  const { branchFrom } = useCalls();
  const sending = useSend();
  const [note, setNote] = useState("");
  const [by, setBy] = useState<Who | null>(null);
  useWarnBeforeClose(note.trim() !== "" && !sending.sent, `Your note for “${step.name}”`);
  const { runId } = run;
  const stepId = step.id;
  const doneByAgent = step.kind === "agent" || step.kind === "review";
  return (
    <form
      aria-label={wayNames[kind]}
      className="flex w-full flex-col gap-2 text-sm"
      onSubmit={(event) => {
        event.preventDefault();
        void sending.send(async () => {
          const made = await branchFrom({ runId, stepId, kind, note: note.trim(), by });
          onStarted(made.runId);
        });
      }}
    >
      <p>{whatHappens(kind)}</p>
      {kind === "redo" && doneByAgent ? <WhoField onChange={setBy} /> : null}
      <NoteField value={note} onChange={setNote} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" look="main" size="small" disabled={sending.off}>
          {wayNames[kind]}
        </Button>
        <Button look="quiet" size="small" onClick={onCancel}>
          Cancel
        </Button>
      </div>
      {sending.problem ? <ProblemNote problem={sending.problem} /> : null}
    </form>
  );
}
