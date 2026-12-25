import type { Template } from "@combraton/drawing";
import { useState } from "react";

import { useCalls } from "../calls.ts";
import { filled } from "../drawing/words.ts";
import { useHost } from "../host.ts";
import { Button, Dialog, ProblemNote } from "../parts/index.ts";
import { StepsPicture } from "../parts/steps-picture.tsx";
import { useSend } from "../use-send.ts";
import { StepsInFull } from "./steps-in-full.tsx";
import { whatIsInIt, whenToUse } from "./template-words.ts";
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

function CardButtons({
  projectId,
  template,
  onOpen,
}: {
  readonly projectId: string;
  readonly template: Template;
  readonly onOpen: (open: Open) => void;
}) {
  const { openProject } = useHost();
  const { name } = template.workflow;
  const edit = () => openProject(projectId, "templates", { id: template.templateId, stepId: null });
  return (
    <div className="mt-auto flex flex-wrap gap-2 pt-1.5">
      <Button look="main" size="small" aria-label={`Use ${name}`} onClick={() => onOpen("use")}>
        Use
      </Button>
      <Button size="small" aria-label={`Edit ${name}`} onClick={edit}>
        Edit
      </Button>
      <Button
        size="small"
        look="quiet"
        aria-label={`Look at ${name}`}
        title="Every step in full"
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

/** One template as a card, with what can be done with it. */
export function TemplateCard({
  projectId,
  template,
  onRemoved,
}: {
  readonly projectId: string;
  readonly template: Template;
  readonly onRemoved: () => void;
}) {
  const [open, setOpen] = useState<Open>(null);
  const { workflow } = template;
  const close = () => setOpen(null);
  const dialog = { template, onClose: close };
  return (
    <li className="flex min-w-0 flex-col gap-1 rounded-2xl border bg-card px-4 pt-3 pb-4 text-card-foreground shadow-card">
      <div className="mb-2 flex h-26 rounded-[10px] bg-background p-1">
        <StepsPicture workflow={workflow} />
      </div>
      <h4 className="text-[0.9375rem] font-bold wrap-anywhere">{workflow.name}</h4>
      <p className="text-[0.8125rem] text-soft wrap-anywhere">{whenToUse(workflow)}</p>
      <p className="text-[0.8125rem] text-muted-foreground">{whatIsInIt(template)}</p>
      <CardButtons projectId={projectId} template={template} onOpen={setOpen} />
      {open === "use" ? <UseDialog projectId={projectId} {...dialog} /> : null}
      {open === "look" ? <LookDialog {...dialog} /> : null}
      {open === "remove" ? (
        <RemoveDialog projectId={projectId} onRemoved={onRemoved} {...dialog} />
      ) : null}
    </li>
  );
}
