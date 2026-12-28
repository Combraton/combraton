import type { Template } from "@combraton/drawing";

import { useCalls } from "../calls.ts";
import { useHost } from "../host.ts";
import { Button, Dialog, ProblemNote } from "../parts/index.ts";
import { FolderNote } from "../setup/folder-note.tsx";
import { TemplateForm } from "../start/template-choice.tsx";
import { useSend } from "../use-send.ts";
import { keeping } from "./kept.ts";

// The answers of each template, until its drawing is asked for.
const answers = keeping<Readonly<Record<string, string>>>({}, (values) =>
  Object.values(values).some((text) => text.trim() !== ""),
);

/** Fill in the blanks of a template, read what it will run, and get its drawing. */
export function UseDialog({
  projectId,
  template,
  onClose,
}: {
  readonly projectId: string;
  readonly template: Template;
  readonly onClose: () => void;
}) {
  const { createWork } = useCalls();
  const { openWork, projectName } = useHost();
  const kept = `${projectId} ${template.templateId}`;
  const place = `Your answers for “${template.workflow.name}” in ${projectName(projectId)}`;
  const [values, setValues] = answers.useKept(kept, place);
  const sending = useSend();
  const open = template.workflow.blanks.some(({ id }) => !values[id]?.trim());
  const draw = () =>
    sending.send(async () => {
      const from = { kind: "template" as const, templateId: template.templateId, values };
      const { workId } = await createWork({ projectId, goal: "", from, chatId: null });
      answers.forget(kept);
      openWork(workId);
    });
  return (
    <Dialog title={`Use “${template.workflow.name}”`} onClose={onClose}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (!open) void draw();
        }}
      >
        <FolderNote projectId={projectId} />
        <TemplateForm template={template} values={values} onChange={setValues} />
        {sending.problem ? <ProblemNote problem={sending.problem} /> : null}
        <div className="sticky -bottom-6 -mx-6 -mb-6 flex flex-wrap items-center gap-2 border-t bg-popover px-6 py-3">
          <Button type="submit" look="main" disabled={open || sending.off}>
            Show the drawing
          </Button>
          <Button look="quiet" onClick={onClose}>
            Cancel
          </Button>
          <p className="text-xs text-muted-foreground">
            {open ? "Fill in every field first." : "Nothing runs until you press Run."}
          </p>
        </div>
      </form>
    </Dialog>
  );
}
