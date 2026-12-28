import type { Workflow } from "@combraton/drawing";
import { CallError } from "@combraton/drawing/views";
import { useState } from "react";

import { useCalls } from "../calls.ts";
import { Button, ProblemNote } from "../parts/index.ts";
import { Field, fieldLook } from "../parts/field.tsx";
import { useSend } from "../use-send.ts";

// Saves it. A server that finds something wrong saves nothing, and that is shown as a problem.
function useSaveTemplate(projectId: string, workflow: Workflow, onSaved: (name: string) => void) {
  const { saveTemplate } = useCalls();
  const sending = useSend();
  const save = async (share: boolean) => {
    const saved = await sending.send(async () => {
      const input = { projectId, workflow, share, replaces: null };
      const { template, problems } = await saveTemplate(input);
      if (template) return;
      const message = problems[0]?.text ?? "This could not be saved.";
      throw new CallError({ reason: "wrongInput", message, nextAction: "Change it, then save." });
    });
    if (saved) onSaved(workflow.name);
  };
  return { sending, save };
}

// The two texts by which a person finds the template again.
function Naming({
  workflow,
  onChange,
}: {
  readonly workflow: Workflow;
  readonly onChange: (workflow: Workflow) => void;
}) {
  return (
    <>
      <Field label="Name">
        <input
          value={workflow.name}
          onChange={(event) => onChange({ ...workflow, name: event.target.value })}
          className={fieldLook}
        />
      </Field>
      <Field label="Use it when">
        <input
          value={workflow.useWhen}
          onChange={(event) => onChange({ ...workflow, useWhen: event.target.value })}
          className={fieldLook}
        />
      </Field>
    </>
  );
}

// An older app would call a file with efforts broken, so the server leaves them out.
function NotShared({ workflow }: { readonly workflow: Workflow }) {
  if (!workflow.steps.some((step) => "agent" in step && step.effort !== undefined)) return null;
  return (
    <p className="text-xs text-muted-foreground">
      The efforts that you chose are not shared. In the file, each step has the usual one.
    </p>
  );
}

/** Name it, say when to use it, and save it for yourself or for the project. */
export function SaveForm({
  projectId,
  workflow,
  blocked,
  onChange,
  onSaved,
}: {
  readonly projectId: string;
  readonly workflow: Workflow;
  readonly blocked: boolean;
  readonly onChange: (workflow: Workflow) => void;
  readonly onSaved: (name: string) => void;
}) {
  const [share, setShare] = useState(false);
  const { sending, save } = useSaveTemplate(projectId, workflow, onSaved);
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        void save(share);
      }}
    >
      <Naming workflow={workflow} onChange={onChange} />
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          className="accent-primary"
          checked={share}
          onChange={(event) => setShare(event.target.checked)}
        />
        Share it with the project, as a file in the project's folder
      </label>
      {share ? <NotShared workflow={workflow} /> : null}
      {sending.problem ? <ProblemNote problem={sending.problem} /> : null}
      <div>
        <Button
          type="submit"
          look="main"
          disabled={blocked || sending.off || workflow.name.trim() === ""}
        >
          Save template
        </Button>
      </div>
    </form>
  );
}
