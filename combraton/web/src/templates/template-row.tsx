import type { Template } from "@combraton/drawing";
import { useState } from "react";

import { useCalls } from "../calls.ts";
import { filled } from "../drawing/words.ts";
import { Button, Dialog, ProblemNote } from "../parts/index.ts";
import { StepsPicture } from "../parts/steps-picture.tsx";
import { useSend } from "../use-send.ts";
import { StepsInFull } from "./steps-in-full.tsx";
import { UseDialog } from "./use-dialog.tsx";

// What it asks for each time, and everything its steps say.
function LookDialog({
  template,
  onClose,
}: {
  readonly template: Template;
  readonly onClose: () => void;
}) {
  const { workflow } = template;
  return (
    <Dialog title={workflow.name} onClose={onClose}>
      <p className="text-sm wrap-anywhere">{filled(workflow.summary, workflow, {})}</p>
      {workflow.blanks.length > 0 ? (
        <p className="text-sm text-muted-foreground wrap-anywhere">
          Each time it asks you: {workflow.blanks.map(({ ask }) => ask).join(" ")}
        </p>
      ) : null}
      <StepsInFull workflow={workflow} values={{}} />
      <div className="flex justify-end">
        <Button onClick={onClose}>Close</Button>
      </div>
    </Dialog>
  );
}

function RemoveDialog({
  projectId,
  template,
  onClose,
  onRemoved,
}: {
  readonly projectId: string;
  readonly template: Template;
  readonly onClose: () => void;
  readonly onRemoved: () => void;
}) {
  const { removeTemplate } = useCalls();
  const sending = useSend();
  const { templateId } = template;
  const remove = async () => {
    const gone = await sending.send(() => removeTemplate({ projectId, templateId }));
    if (!gone) return;
    // Gone for the person at once: the list catches up.
    onClose();
    onRemoved();
  };
  return (
    <Dialog title={`Remove "${template.workflow.name}"?`} onClose={onClose}>
      <p className="text-sm">Work that was started from it keeps its drawing.</p>
      {sending.problem ? <ProblemNote problem={sending.problem} /> : null}
      <div className="flex justify-end gap-2">
        <Button onClick={onClose}>Keep it</Button>
        <Button look="danger" disabled={sending.off} onClick={() => void remove()}>
          Remove it
        </Button>
      </div>
    </Dialog>
  );
}

type Open = "use" | "look" | "remove" | null;

function RowButtons({
  template,
  onOpen,
}: {
  readonly template: Template;
  readonly onOpen: (open: Open) => void;
}) {
  const { name } = template.workflow;
  return (
    <div className="flex gap-2">
      <Button size="small" aria-label={`Use ${name}`} onClick={() => onOpen("use")}>
        Use
      </Button>
      <Button
        size="small"
        look="quiet"
        aria-label={`Look at ${name}`}
        onClick={() => onOpen("look")}
      >
        Look
      </Button>
      {template.from === "yours" ? (
        <Button
          size="small"
          look="quiet"
          aria-label={`Remove ${name}`}
          onClick={() => onOpen("remove")}
        >
          Remove
        </Button>
      ) : null}
    </div>
  );
}

/** One template in the list, with what can be done with it. */
export function TemplateRow({
  projectId,
  template,
  onRemoved,
}: {
  readonly projectId: string;
  readonly template: Template;
  readonly onRemoved: () => void;
}) {
  const [open, setOpen] = useState<Open>(null);
  const { name, useWhen } = template.workflow;
  const close = () => setOpen(null);
  const dialog = { template, onClose: close };
  return (
    <li className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-3 text-card-foreground">
      <div className="w-24 shrink-0">
        <StepsPicture workflow={template.workflow} />
      </div>
      <div className="min-w-0 flex-1 basis-56 wrap-anywhere">
        <h3 className="text-sm font-semibold">{name}</h3>
        <p className="text-sm text-muted-foreground">{useWhen}</p>
      </div>
      <RowButtons template={template} onOpen={setOpen} />
      {open === "use" ? <UseDialog projectId={projectId} {...dialog} /> : null}
      {open === "look" ? <LookDialog {...dialog} /> : null}
      {open === "remove" ? (
        <RemoveDialog projectId={projectId} onRemoved={onRemoved} {...dialog} />
      ) : null}
    </li>
  );
}
